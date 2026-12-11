<?php

use App\Modules\Agencies\Models\Depot;
use App\Modules\Audit\Models\AuditLog;
use App\Modules\Documents\Models\DocumentLink;
use App\Modules\Identity\Models\Permission;
use App\Modules\Identity\Models\Role;
use App\Modules\Identity\Models\RolePermission;
use App\Modules\Mobile\Models\MobileOperation;
use App\Modules\Stock\Models\StockLocation;
use App\Modules\Tours\Enums\TourStatus;
use App\Modules\Tours\Models\TourReturnLine;
use Database\Seeders\RoleSeeder;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\Support\DriverLoading;
use Tests\Support\MobileTours;
use Tests\Support\MobileUsers;

/**
 * `depot.return.confirm` : le dépôt confirme physiquement chaque colis revenu
 * d'une tournée (état, motif, emplacement, photos), avant ou après le scan du
 * chauffeur ; les écarts sont notés, jamais effacés, et rien ne régresse.
 */
beforeEach(function (): void {
    Storage::fake('local');
    $this->seed();
    $this->s = DriverLoading::scenario();
    $this->s->tour->update(['status' => TourStatus::IN_PROGRESS]);
    $this->depot = Depot::findOrFail($this->s->tour->depot_id);
    $this->headers = ['driver' => MobileUsers::headers($this, 'chauffeur@depot.test'), 'depot' => MobileUsers::headers($this, 'agent@depot.test')];
    $this->as = function (string $who, array $operations): array {
        app('auth')->forgetGuards();

        return $this->withHeaders($this->headers[$who])->postJson('/api/v1/mobile/sync/operations', ['protocol' => 1, 'operations' => $operations])->assertOk()->json('results');
    };
    $this->confirm = fn (array $payload = [], $tour = null): array => DriverLoading::operation('depot.return.confirm', $tour ?? $this->s->tour, ['packageBarcode' => 'B-1', 'condition' => 'ok', ...$payload]);
    $this->unload = fn (array $payload = []): array => DriverLoading::operation('tour.package.unload', $this->s->tour, ['packageBarcode' => 'B-1', 'condition' => 'ok', ...$payload]);
    $this->returned = fn () => AuditLog::where('action', 'order_service_package.returned');
    ($this->as)('driver', [DriverLoading::operation('tour.package.load', $this->s->tour, ['packageBarcode' => 'B-1'])]);
});

it('confirme un colis déchargé par le chauffeur : retourné au dépôt', function (): void {
    ($this->as)('driver', [($this->unload)()]);

    [$result] = ($this->as)('depot', [($this->confirm)()]);
    $line = TourReturnLine::sole();

    expect($result['result'])->toBe('accepted')->and($result['data']['id'])->toBe($this->s->tour->id)
        ->and($result['data']['lines'][0])->toMatchArray(['barcode' => 'B-1', 'status' => 'returned', 'unloadCondition' => 'ok', 'confirmCondition' => 'ok'])
        ->and(($this->s->line)('B-1')->status)->toBe('returned')
        ->and($line->confirmed_at)->not->toBeNull()->and($line->confirmed_by)->not->toBeNull()->and($line->confirm_condition)->toBe('ok')
        ->and(($this->returned)()->sole()->old_values)->toBe(['status' => 'unloaded'])
        ->and(($this->returned)()->sole()->new_values)->toMatchArray(['status' => 'returned', 'tourId' => $this->s->tour->id, 'driverScanned' => true, 'driverCondition' => 'ok', 'mismatch' => false]);
});

it('accepte la confirmation avant le scan du chauffeur, puis le scan tardif sans régression', function (): void {
    [$confirmed] = ($this->as)('depot', [($this->confirm)()]);
    [$late] = ($this->as)('driver', [($this->unload)()]);
    $line = TourReturnLine::sole();

    expect($confirmed['result'])->toBe('accepted')->and($late['result'])->toBe('accepted')
        ->and(($this->s->line)('B-1')->status)->toBe('returned')
        ->and($line->confirmed_at)->not->toBeNull()->and($line->unloaded_at)->not->toBeNull()
        ->and(($this->returned)()->sole()->new_values)->toMatchArray(['driverScanned' => false, 'driverCondition' => null, 'mismatch' => false])
        ->and(AuditLog::where('action', 'order_service_package.unloaded')->sole()->new_values)->toMatchArray(['status' => 'returned', 'late' => true]);
});

it('note l’écart entre l’état vu par le chauffeur et celui constaté au dépôt', function (): void {
    ($this->as)('driver', [($this->unload)()]);

    [$result] = ($this->as)('depot', [($this->confirm)(['condition' => 'damaged', 'reason' => 'Carton écrasé'])]);

    expect($result['result'])->toBe('accepted')
        ->and(TourReturnLine::sole()->only(['unload_condition', 'confirm_condition', 'confirm_reason']))->toBe(['unload_condition' => 'ok', 'confirm_condition' => 'damaged', 'confirm_reason' => 'Carton écrasé'])
        ->and(($this->returned)()->sole()->new_values)->toMatchArray(['condition' => 'damaged', 'driverCondition' => 'ok', 'mismatch' => true]);
});

it('exige un motif pour un colis endommagé, refuse un colis livré ou jamais chargé', function (): void {
    [$noReason] = ($this->as)('depot', [($this->confirm)(['condition' => 'damaged'])]);
    [$neverLoaded] = ($this->as)('depot', [($this->confirm)(['packageBarcode' => 'B-2'])]);
    ($this->s->line)('B-1')->forceFill(['status' => 'delivered'])->save();
    [$delivered] = ($this->as)('depot', [($this->confirm)()]);

    expect($noReason['code'])->toBe('invalid')->and($neverLoaded['result'])->toBe('conflict')
        ->and($delivered['result'])->toBe('conflict')->and($delivered['message'])->toContain('livré')
        ->and(($this->s->line)('B-1')->status)->toBe('delivered')->and(TourReturnLine::count())->toBe(0);
});

it('ne connaît pas la tournée d’un dépôt non servi, ni sans le droit de réceptionner les retours', function (): void {
    $far = MobileTours::tour(Depot::factory()->forAgency($this->depot->agency)->create(), 'T-LOIN', ['status' => TourStatus::IN_PROGRESS]);
    [$elsewhere] = ($this->as)('depot', [($this->confirm)([], $far)]);
    $role = Role::where('organization_id', $this->s->org->id)->where('code', RoleSeeder::DEPOT_AGENT_CODE)->sole();
    RolePermission::where('role_id', $role->id)->where('permission_id', Permission::where('code', 'tours.receive_returns')->value('id'))->delete();
    [$forbidden] = ($this->as)('depot', [($this->confirm)()]);

    expect($elsewhere['code'])->toBe('not_found')->and($forbidden['code'])->toBe('forbidden')
        ->and(($this->s->line)('B-1')->status)->toBe('loaded');
});

it('range le colis confirmé à un emplacement du dépôt, et refuse un emplacement inconnu ou d’un autre dépôt', function (): void {
    $shelf = StockLocation::factory()->forDepot($this->depot)->create(['location_code' => 'R-01']);
    StockLocation::factory()->forDepot(Depot::factory()->forAgency($this->depot->agency)->create())->create(['location_code' => 'Z-01']);

    [$unknown] = ($this->as)('depot', [($this->confirm)(['locationCode' => 'X-99'])]);
    [$foreign] = ($this->as)('depot', [($this->confirm)(['locationCode' => 'Z-01'])]);
    $before = ($this->s->line)('B-1')->status;
    [$stored] = ($this->as)('depot', [($this->confirm)(['locationCode' => 'R-01'])]);

    expect($unknown['code'])->toBe('invalid')->and($foreign['code'])->toBe('invalid')->and($before)->toBe('loaded')
        ->and($stored['result'])->toBe('accepted')->and($stored['data']['lines'][0]['locationCode'])->toBe('R-01')
        ->and(($this->s->line)('B-1')->package->current_stock_location_id)->toBe($shelf->id)
        ->and(TourReturnLine::sole()->stock_location_id)->toBe($shelf->id)
        ->and(AuditLog::where('action', 'package.stored')->count())->toBe(1);
});

it('ne double rien au rejeu ni à la seconde confirmation, et rattache la photo', function (): void {
    $file = UploadedFile::fake()->image('carton.jpg', 30, 30);
    $sha = hash_file('sha256', $file->getRealPath());
    app('auth')->forgetGuards(); // l'envoi se fait au nom de l'agent, pas du chauffeur qui vient de charger
    $this->withHeaders($this->headers['depot'] + ['Accept' => 'application/json'])->post('/api/v1/mobile/sync/media', ['file' => $file, 'sha256' => $sha, 'operationId' => (string) Str::uuid()])->assertCreated();
    $operation = ($this->confirm)(['photoSha256s' => [$sha]]);

    [$first] = ($this->as)('depot', [$operation]);
    [$replay] = ($this->as)('depot', [$operation]);
    [$again] = ($this->as)('depot', [($this->confirm)(['condition' => 'damaged', 'reason' => 'Vu plus tard'])]);

    expect($first['result'])->toBe('accepted')->and($replay)->toEqual($first)->and($again['result'])->toBe('accepted')
        ->and(($this->returned)()->count())->toBe(1)->and(TourReturnLine::sole()->confirm_condition)->toBe('ok')
        ->and(DocumentLink::where('entity_type', 'tour_return_line')->where('entity_id', TourReturnLine::sole()->id)->count())->toBe(1);
});

it('ne rend que le colis confirmé : le journal et la réponse ne portent pas tout le retour', function (): void {
    ($this->s->line)('B-2')->update(['status' => 'prepared']);
    ($this->as)('driver', [DriverLoading::operation('tour.package.load', $this->s->tour, ['packageBarcode' => 'B-2'])]);

    [$result] = ($this->as)('depot', [($this->confirm)(['packageBarcode' => 'B-2'])]);
    $stored = MobileOperation::where('operation_id', $result['operationId'])->sole()->response;

    expect($result['result'])->toBe('accepted')->and($result['data']['version'])->not->toBeNull()
        ->and(array_column($result['data']['lines'], 'barcode'))->toBe(['B-2'])
        ->and($result['data']['lines'][0])->toMatchArray(['status' => 'returned', 'confirmCondition' => 'ok'])
        ->and(array_column($stored['data']['lines'], 'barcode'))->toBe(['B-2']);
    // Le flux, lui, sert toujours le retour entier.
    $feed = $this->withHeaders($this->headers['depot'])->getJson("/api/v1/mobile/sync/bootstrap?scope=depot:{$this->depot->id}")->assertOk()->json('entities.tourReturns');
    expect(array_column($feed[0]['lines'], 'barcode'))->toBe(['B-1', 'B-2']);
});
