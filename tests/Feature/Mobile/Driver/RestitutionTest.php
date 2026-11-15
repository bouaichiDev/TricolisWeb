<?php

use App\Modules\Audit\Models\AuditLog;
use App\Modules\Documents\Models\DocumentLink;
use App\Modules\Mobile\Sync\SyncCursor;
use App\Modules\Packages\Models\Package;
use App\Modules\Tours\Enums\TourStatus;
use App\Modules\Tours\Models\TourReturn;
use App\Modules\Tours\Models\TourReturnLine;
use Carbon\CarbonImmutable;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\Support\Mobile\Restitution;
use Tests\Support\MobileTours;

/**
 * Restitution : un colis chargé par un chauffeur reste physiquement dans son camion alors que la tournée a changé de
 * chauffeur. Il doit pouvoir le rendre au dépôt, sans que rien d'autre de cette tournée lui soit rouvert.
 */
beforeEach(function (): void {
    Storage::fake('local');
    $this->seed();
    $this->r = Restitution::loaded($this);
    $this->c = $this->r->c;
});

it('liste ses colis restés au camion, avec les seuls champs du contrat, et rien d’autre de la tournée', function (): void {
    $c = $this->c;
    $order = $c->line('C-1')->package->order;
    MobileTours::plan($c->tour, $order, [Package::factory()->create(['order_id' => $order->id, 'barcode' => 'JAMAIS-CHARGE'])], 2);
    expect($this->r->list())->toBe([]);

    $this->r->reassign();
    $response = $c->pull('driver', 'bootstrap', ['scope' => 'driver'])->assertOk();
    $changes = $c->pull('driver', 'changes', ['scope' => 'driver', 'since' => SyncCursor::encode(CarbonImmutable::now()->subMinute())])->assertOk();
    $line = $c->line('C-1');
    $audit = AuditLog::where('action', 'order_service_package.loaded')->where('entity_id', $line->id)->sole();
    $rows = collect($response->json('entities.truckRestitutions'))->sortBy('barcode')->values();

    expect($rows->pluck('barcode')->all())->toBe(['C-1', 'C-2'])
        ->and($rows[0])->toEqual([
            'id' => $line->id, 'servicePackageId' => $line->id, 'packageId' => $line->package_id, 'barcode' => 'C-1', 'aliases' => [],
            'tourId' => $c->tour->id, 'tourNumber' => 'T-CHAINE', 'loadedAt' => $audit->created_at->toIso8601String(), 'status' => 'loaded',
        ])
        ->and(collect($changes->json('upserts.truckRestitutions'))->pluck('id')->sort()->values()->all())->toBe($rows->pluck('id')->sort()->values()->all())
        // L'ancienne tournée reste fermée : ni tournée, ni arrêts, ni lignes.
        ->and($response->json('entities.tours'))->toBe([])->and($response->json('entities.tourStops'))->toBe([])->and($response->json('entities.tourPackages'))->toBe([])
        ->and($changes->json('upserts.tours'))->toBe([])->and($changes->json('upserts.tourStops'))->toBe([])->and($changes->json('upserts.tourPackages'))->toBe([]);
    // Ni client, ni commande, ni service, ni arrêt, ni autre colis de la tournée.
    $served = json_encode($response->json('entities'));
    expect($served)->not->toContain('JAMAIS-CHARGE')->not->toContain($c->service->id)->not->toContain($c->stop->id)
        ->not->toContain($order->order_number)->not->toContain('ikea');
});

it('vaut aussi pour une tournée restée sans chauffeur, et pour une tournée reprise avant son départ', function (string $case): void {
    $c = $this->c;
    match ($case) {
        'sans chauffeur' => $c->tour->update(['driver_id' => null]),
        'pas partie' => $c->tour->fresh()->update(['driver_id' => $this->r->newcomer->id, 'status' => TourStatus::PLANNED, 'actual_start_at' => null]),
    };

    expect(collect($this->r->list())->pluck('barcode')->sort()->values()->all())->toBe(['C-1', 'C-2']);
    [$result] = $c->push('driver', [$this->r->restitute('C-1')]);

    expect($result['result'])->toBe('accepted')->and($c->line('C-1')->status)->toBe('unloaded')
        ->and(AuditLog::where('action', 'order_service_package.restituted')->sole()->new_values['currentDriverId'])->toBe($c->tour->fresh()->driver_id);
})->with(['sans chauffeur', 'pas partie']);

it('change l’empreinte quand la liste change, et omet la liste sinon', function (): void {
    $c = $this->c;
    $pull = fn (?string $etag = null) => $c->pull('driver', 'changes', ['scope' => 'driver', 'since' => SyncCursor::encode(CarbonImmutable::now()->subMinute()), ...($etag === null ? [] : ['etag' => $etag])])->assertOk()->json();
    $this->r->reassign();
    $etag = $pull()['etag'];

    $same = $pull($etag);
    [$result] = $c->push('driver', [$this->r->restitute('C-1')]);
    $after = $pull($etag);

    expect($same['snapshotsUnchanged'])->toBeTrue()->and($same['upserts'])->toBe([])
        ->and($result['result'])->toBe('accepted')->and($after['etag'])->not->toBe($etag)
        ->and(collect($after['upserts']['truckRestitutions'])->pluck('barcode')->all())->toBe(['C-2']);
});

it('restitue : la ligne passe déchargée, le dépôt confirme, la ligne resert au nouveau chauffeur', function (): void {
    $c = $this->c;
    $this->r->reassign();
    $old = $c->driver;

    [$result] = $c->push('driver', [$this->r->restitute('C-1')]);
    $line = $c->line('C-1');
    $restituted = AuditLog::where('action', 'order_service_package.restituted')->sole();

    expect($result['result'])->toBe('accepted')
        ->and(array_keys($result['data']))->toBe(['id', 'servicePackageId', 'packageId', 'barcode', 'aliases', 'tourId', 'tourNumber', 'loadedAt', 'status'])
        ->and($result['data']['status'])->toBe('unloaded')->and($line->status)->toBe('unloaded')
        ->and(TourReturnLine::sole()->only(['order_service_package_id', 'unload_condition', 'unloaded_by', 'confirmed_at']))
        ->toBe(['order_service_package_id' => $line->id, 'unload_condition' => 'ok', 'unloaded_by' => $old->user_id, 'confirmed_at' => null])
        ->and(AuditLog::where('action', 'order_service_package.unloaded')->count())->toBe(1)
        ->and($restituted->user_id)->toBe($old->user_id)->and($restituted->entity_id)->toBe($line->id)
        ->and($restituted->old_values)->toBe(['status' => 'loaded'])
        ->and($restituted->new_values)->toEqual(['status' => 'unloaded', 'tourId' => $c->tour->id, 'previousDriverId' => $old->id, 'currentDriverId' => $this->r->newcomer->id, 'condition' => 'ok'])
        ->and(collect($this->r->list())->pluck('barcode')->all())->toBe(['C-2']);

    // Le dépôt voit le colis au retour de la tournée, et le confirme.
    $depot = $c->pull('depot', 'bootstrap', ['scope' => "depot:{$c->depot->id}"])->assertOk()->json('entities.tourReturns');
    expect(collect($depot)->pluck('tourNumber')->all())->toContain('T-CHAINE');
    [$confirmed] = $c->push('depot', [$c->confirm('C-1')]);
    expect($confirmed['result'])->toBe('accepted')->and($c->line('C-1')->status)->toBe('returned');

    // Elle redevient utilisable : préparée de nouveau, chargée par le nouveau chauffeur, à lui désormais.
    [$prepared] = $c->push('depot', [$c->prepare('C-1', 'prepared', 'returned')]);
    [$loaded] = $this->r->pushNewcomer([$c->load('C-1')]);
    $last = AuditLog::where('action', 'order_service_package.loaded')->where('entity_id', $line->id)->latest('created_at')->latest('id')->first();

    expect($prepared['result'])->toBe('accepted')->and($loaded['result'])->toBe('accepted')->and($c->line('C-1')->status)->toBe('loaded')
        ->and($last->user_id)->toBe($this->r->newcomer->user_id)
        ->and(collect($this->r->list())->pluck('barcode')->all())->toBe(['C-2']);
});

it('retrouve aussi le colis par sa ligne ; un rejeu rend la même réponse sans rien écrire de plus', function (): void {
    $c = $this->c;
    $this->r->reassign();
    $operation = $c->operation('tour.package.restitute', ['servicePackageId' => $c->line('C-1')->id, 'condition' => 'damaged', 'reason' => 'Coin enfoncé']);

    [$first] = $c->push('driver', [$operation]);
    $audits = AuditLog::count();
    [$replay] = $c->push('driver', [$operation]);

    expect($first['result'])->toBe('accepted')->and($replay)->toEqual($first)
        ->and(AuditLog::count())->toBe($audits)->and(TourReturn::count())->toBe(1)->and(TourReturnLine::count())->toBe(1)
        ->and(TourReturnLine::sole()->only(['unload_condition', 'unload_reason']))->toBe(['unload_condition' => 'damaged', 'unload_reason' => 'Coin enfoncé']);
});

it('rattache ses photos à la ligne de retour ; un état qui l’exige demande son motif', function (): void {
    $c = $this->c;
    $this->r->reassign();
    $file = UploadedFile::fake()->image('coin.jpg', 30, 30);
    $sha = hash_file('sha256', $file->getRealPath());
    app('auth')->forgetGuards();
    $this->withHeaders($c->headers['driver'] + ['Accept' => 'application/json'])->post('/api/v1/mobile/sync/media', ['file' => $file, 'sha256' => $sha, 'operationId' => (string) Str::uuid()])->assertCreated();

    [$noReason] = $c->push('driver', [$this->r->restitute('C-1', ['condition' => 'damaged', 'photoSha256s' => [$sha]])]);
    expect($noReason)->toMatchArray(['result' => 'rejected', 'code' => 'invalid'])->and($c->line('C-1')->status)->toBe('loaded');

    [$result] = $c->push('driver', [$this->r->restitute('C-1', ['condition' => 'damaged', 'reason' => 'Coin enfoncé', 'photoSha256s' => [$sha]])]);

    expect($result['result'])->toBe('accepted')
        ->and(DocumentLink::where('entity_type', 'tour_return_line')->where('entity_id', TourReturnLine::sole()->id)->count())->toBe(1)
        ->and(AuditLog::where('action', 'tour_return_line.photo_linked')->count())->toBe(1);
});
