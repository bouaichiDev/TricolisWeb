<?php

use App\Modules\Agencies\Models\Depot;
use App\Modules\Audit\Models\AuditLog;
use App\Modules\Customers\Models\Customer;
use App\Modules\Identity\Models\Permission;
use App\Modules\Identity\Models\Role;
use App\Modules\Identity\Models\RolePermission;
use App\Modules\Orders\Models\OrderServicePackage;
use App\Modules\Packages\Models\Package;
use App\Modules\Tours\Enums\TourStatus;
use App\Modules\Tours\Models\TourStopService;
use Database\Seeders\RoleSeeder;
use Illuminate\Support\Str;
use Tests\Support\MobileTours;
use Tests\Support\MobileUsers;
use Tests\Support\Receptions;

/**
 * `tour.package.prepare` : préparer un colis d'une tournée du dépôt (prêt,
 * manquant, endommagé). L'état vu par l'agent arbitre : changé entre-temps,
 * conflit ; jamais d'écrasement.
 */
beforeEach(function (): void {
    $this->seed();
    $this->org = authOrganization();
    [, $depot] = MobileUsers::depotAgent($this->org);
    $customer = Customer::factory()->create(['organization_id' => $this->org->id, 'code' => 'ikea']);
    Receptions::reception($customer, $depot, '45879', ['B-1', 'B-2']);
    Receptions::reception($customer, Depot::factory()->forAgency($depot->agency)->create(), '99999', ['F-1']);
    $this->package = fn (string $code): Package => Package::where('barcode', $code)->sole();
    $this->tour = MobileTours::tour($depot, 'T-JOUR');
    MobileTours::plan($this->tour, ($this->package)('B-1')->order, [($this->package)('B-1')]);
    $this->line = OrderServicePackage::where('package_id', ($this->package)('B-1')->id)->sole();
    $this->foreign = MobileTours::tour(Depot::where('id', ($this->package)('F-1')->order->depot_id)->sole(), 'T-AUTRE');
    MobileTours::plan($this->foreign, ($this->package)('F-1')->order, [($this->package)('F-1')]);

    $this->op = fn (array $payload): array => [
        'operationId' => (string) Str::uuid(), 'type' => 'tour.package.prepare', 'dependsOn' => [], 'entityVersion' => null,
        'target' => ['type' => 'tour', 'id' => $this->tour->id], 'occurredAtDevice' => '2026-10-31T08:00:00+01:00',
        'payload' => ['tourId' => $this->tour->id, 'packageBarcode' => 'B-1', 'status' => 'prepared', 'expectedStatus' => 'pending', ...$payload],
    ];
    $this->push = fn (array $operations): array => $this->withHeaders(MobileUsers::headers($this, 'agent@depot.test'))
        ->postJson('/api/v1/mobile/sync/operations', ['protocol' => 1, 'operations' => $operations])->assertOk()->json('results');
    $this->audits = fn (): int => AuditLog::where('action', 'order_service_package.prepared')->where('entity_id', $this->line->id)->count();
});

it('prépare un colis, une seule fois même rejoué', function (): void {
    $operation = ($this->op)([]);

    [$first] = ($this->push)([$operation]);
    [$again] = ($this->push)([$operation]);
    [$same] = ($this->push)([($this->op)(['expectedStatus' => 'prepared'])]);

    expect($first['result'])->toBe('accepted')
        ->and($first['data']['preparation'])->toBe('prepared')
        ->and($again)->toEqual($first)
        ->and($same['result'])->toBe('accepted')
        ->and($this->line->fresh()->status)->toBe('prepared')
        ->and(($this->audits)())->toBe(1);
});

it('exige un commentaire pour un colis manquant ou endommagé, et l’audite', function (): void {
    [$refused] = ($this->push)([($this->op)(['status' => 'damaged'])]);
    [$accepted] = ($this->push)([($this->op)(['status' => 'damaged', 'comment' => 'Carton éventré'])]);

    expect($refused['code'])->toBe('invalid')
        ->and($accepted['result'])->toBe('accepted')
        ->and(AuditLog::where('action', 'order_service_package.prepared')->sole()->new_values)->toMatchArray(['status' => 'damaged', 'comment' => 'Carton éventré']);
});

it('refuse un état inconnu du référentiel', function (): void {
    [$result] = ($this->push)([($this->op)(['status' => 'livre'])]);

    expect($result['code'])->toBe('invalid');
});

it('met en conflit une préparation décidée sur un état périmé', function (): void {
    $this->line->update(['status' => 'missing']);

    [$result] = ($this->push)([($this->op)([])]);

    expect($result['result'])->toBe('conflict')
        ->and($result['current']['preparation'])->toBe('missing')
        ->and($this->line->fresh()->status)->toBe('missing');
});

it('ne trouve ni une ligne retirée de la tournée, ni la tournée d’un dépôt non servi', function (string $case): void {
    $case === 'retirée'
        ? TourStopService::query()->update(['is_active_assignment' => false])
        : null;
    $payload = $case === 'retirée' ? [] : ['tourId' => $this->foreign->id, 'packageBarcode' => 'F-1'];

    [$result] = ($this->push)([($this->op)($payload)]);

    expect($result['code'])->toBe('not_found');
})->with(['retirée', 'autre dépôt']);

it('refuse de préparer une tournée terminée', function (): void {
    $this->tour->update(['status' => TourStatus::COMPLETED]);

    [$result] = ($this->push)([($this->op)([])]);

    expect($result['code'])->toBe('invalid');
});

it('refuse la préparation sans le droit tours.prepare', function (): void {
    $role = Role::where('organization_id', $this->org->id)->where('code', RoleSeeder::DEPOT_AGENT_CODE)->sole();
    RolePermission::where('role_id', $role->id)->where('permission_id', Permission::where('code', 'tours.prepare')->value('id'))->delete();

    [$result] = ($this->push)([($this->op)([])]);

    expect($result['code'])->toBe('forbidden');
});

it('ne pose pas « chargé » et ne touche pas un colis déjà chargé', function (): void {
    [$chosen] = ($this->push)([($this->op)(['status' => 'loaded'])]);
    $this->line->update(['status' => 'loaded']);
    [$reprepared] = ($this->push)([($this->op)(['status' => 'prepared', 'expectedStatus' => 'loaded'])]);

    expect($chosen['code'])->toBe('invalid')->and($reprepared['code'])->toBe('invalid')
        ->and($this->line->fresh()->status)->toBe('loaded');
});

it('ne prépare pas une ligne d’une autre tournée désignée par son identifiant', function (): void {
    $foreignLine = OrderServicePackage::where('package_id', ($this->package)('F-1')->id)->sole();

    [$result] = ($this->push)([($this->op)(['packageBarcode' => null, 'servicePackageId' => $foreignLine->id])]);

    expect($result['code'])->toBe('not_found')->and($foreignLine->fresh()->status)->toBe('pending');
});

it('refuse de préparer une tournée hors de la fenêtre servie', function (): void {
    $this->tour->update(['tour_date' => now()->addDays(5)->toDateString()]);

    [$result] = ($this->push)([($this->op)([])]);

    expect($result['code'])->toBe('invalid');
});

it('garde le commentaire ajouté sur un état inchangé', function (): void {
    $this->line->update(['status' => 'damaged']);

    [$result] = ($this->push)([($this->op)(['status' => 'damaged', 'expectedStatus' => 'damaged', 'comment' => 'Angle écrasé aussi'])]);

    expect($result['result'])->toBe('accepted')
        ->and(AuditLog::where('action', 'order_service_package.noted')->sole()->new_values)->toMatchArray(['status' => 'damaged', 'comment' => 'Angle écrasé aussi']);
});

it('refuse à la préparation tout état posé après le chargement', function (string $status): void {
    [$result] = ($this->push)([($this->op)(['status' => $status, 'comment' => 'x'])]);

    expect($result['code'])->toBe('invalid')->and($this->line->fresh()->status)->toBe('pending');
})->with(['loaded', 'unloaded', 'returned', 'delivered', 'refused', 'not_delivered']);

it('ne re-prépare pas un colis parti ou déchargé', function (string $status): void {
    $this->line->update(['status' => $status]);

    [$result] = ($this->push)([($this->op)(['expectedStatus' => $status])]);

    expect($result['code'])->toBe('invalid')->and($this->line->fresh()->status)->toBe($status);
})->with(['loaded', 'unloaded', 'delivered', 'refused', 'not_delivered']);

it('re-prépare un colis retourné au dépôt', function (): void {
    $this->line->update(['status' => 'returned']);

    [$result] = ($this->push)([($this->op)(['expectedStatus' => 'returned'])]);

    expect($result['result'])->toBe('accepted')->and($this->line->fresh()->status)->toBe('prepared');
});

it('suit la configuration, et sert à l’appareil les états qu’il peut proposer', function (): void {
    config(['mobile.depot.prepare_refused_targets' => ['damaged'], 'mobile.depot.prepare_refused_sources' => ['prepared']]);
    $settings = $this->withHeaders(MobileUsers::headers($this, 'agent@depot.test'))->getJson('/api/v1/mobile/sync/bootstrap?scope=depot:'.$this->tour->depot_id)->json('referentials.settings.prepare');
    [$target] = ($this->push)([($this->op)(['status' => 'damaged', 'comment' => 'x'])]);
    [$loaded] = ($this->push)([($this->op)(['status' => 'loaded'])]);
    $this->line->update(['status' => 'prepared']);
    [$source] = ($this->push)([($this->op)(['status' => 'missing', 'comment' => 'x', 'expectedStatus' => 'prepared'])]);

    expect($target['code'])->toBe('invalid')->and($loaded['result'])->toBe('accepted')->and($source['code'])->toBe('invalid')
        ->and($settings['frozenSources'])->toBe(['prepared'])
        ->and($settings['targets'])->toContain('prepared', 'missing', 'pending')->not->toContain('damaged');
});
