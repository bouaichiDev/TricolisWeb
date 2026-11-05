<?php

use App\Modules\Audit\Models\AuditLog;
use App\Modules\Claims\Models\Claim;
use App\Modules\Mobile\Models\MobileOperation;
use App\Modules\Organizations\Models\Organization;
use App\Modules\PackageAnomalies\Models\PackageAnomaly;
use App\Modules\PackageAnomalies\Support\AnomalyCodes;
use App\Modules\Retention\Models\RetentionHold;
use App\Modules\Tours\Models\TourReturn;
use Illuminate\Support\Facades\DB;
use Tests\Support\Mobile\SyncChain;
use Tests\Support\MobileTours;

/**
 * Un gel protège ce qui concerne l'entité, d'après ce que le serveur a résolu, pas d'après ce que l'appareil a dit de sa cible :
 * presque toutes les opérations visent une tournée, et un client peut envoyer `target: null` ou un faux `tourId`.
 */
beforeEach(function (): void {
    $this->seed();
    $this->c = SyncChain::start($this);
    $this->pushed = function (array $operation, string $who = 'driver', int $daysAgo = 100): MobileOperation {
        $this->c->push($who, [$operation]);
        $row = MobileOperation::where('operation_id', $operation['operationId'])->sole();
        $row->forceFill(['received_at' => now()->subDays($daysAgo), 'occurred_at_device' => now()->subDays($daysAgo)])->save();

        return $row;
    };
    $this->hold = fn (string $type, string $id): RetentionHold => RetentionHold::create(['organization_id' => $this->c->org->id, 'entity_type' => $type, 'entity_id' => $id, 'reason' => 'Litige']);
    $this->retained = function (MobileOperation $row): bool {
        $this->artisan('tricolis:mobile-retention')->assertSuccessful();

        return ! array_key_exists('minimized', (array) $row->fresh()->response);
    };
    $this->anonymous = fn (array $operation): array => [...$operation, 'target' => null];
});

it('garde une opération de cible tournée, ou sans cible, sous le gel de son colis', function (bool $withoutTarget): void {
    $c = $this->c;
    $operation = $c->prepare('C-1');
    $row = ($this->pushed)($withoutTarget ? ($this->anonymous)($operation) : $operation, 'depot');
    ($this->hold)('package', $c->line('C-1')->package_id);

    expect($row->result)->toBe('accepted')->and(($this->retained)($row))->toBeTrue();
})->with(['cible tournée' => [false], 'sans cible' => [true]]);

it('garde une opération sans cible sous le gel de sa tournée', function (): void {
    $c = $this->c;
    $row = ($this->pushed)(($this->anonymous)($c->prepare('C-1')), 'depot');
    ($this->hold)('tour', $c->tour->id);

    expect($row->target_id)->toBeNull()->and(($this->retained)($row))->toBeTrue();
});

it('ne croit pas la cible dite par l’appareil : le gel suit la tournée réellement visée', function (): void {
    $c = $this->c;
    $elsewhere = MobileTours::tour($c->depot, 'T-AILLEURS');
    $row = ($this->pushed)([...$c->prepare('C-1'), 'target' => ['type' => 'tour', 'id' => $elsewhere->id]], 'depot');
    ($this->hold)('tour', $c->tour->id);

    expect(($this->retained)($row))->toBeTrue();
});

it('propage : réclamation, anomalie, retour et réception protègent les opérations de leur tournée et de leurs colis', function (string $type): void {
    $c = $this->c;
    $row = ($this->pushed)($c->prepare('C-1'), 'depot');
    $id = match ($type) {
        'claim' => Claim::factory()->create(['organization_id' => $c->org->id, 'customer_id' => $c->line('C-1')->package->order->customer_id, 'tour_id' => $c->tour->id, 'closed_at' => now()])->id,
        'package_anomaly' => PackageAnomaly::create(['organization_id' => $c->org->id, 'package_id' => $c->line('C-1')->package_id, 'anomaly_type' => 'missing', 'source' => 'manual', 'status' => AnomalyCodes::found(), 'opened_at' => now(), 'version' => 1])->id,
        'tour_return' => TourReturn::create(['organization_id' => $c->org->id, 'tour_id' => $c->tour->id, 'depot_id' => $c->tour->depot_id, 'reconciled_at' => now()])->id,
        'reception' => $c->reception->id,
    };
    ($this->hold)($type, $id);

    expect(($this->retained)($row))->toBeTrue();
})->with(['claim', 'package_anomaly', 'tour_return', 'reception']);

it('propage du colis et de la tournée vers la réclamation et l’anomalie : ce qui les concerne reste', function (): void {
    $c = $this->c;
    $service = $c->operation('tour.service.start', ['orderServiceId' => $c->service->id]);
    $row = ($this->pushed)($service);
    ($this->hold)('package', $c->line('C-1')->package_id);

    expect(($this->retained)($row))->toBeTrue();
});

it('ne protège pas ce qui ne concerne pas l’entité gelée, et rend la ligne une fois le gel levé', function (): void {
    $c = $this->c;
    $elsewhere = MobileTours::tour($c->depot, 'T-AILLEURS');
    $free = ($this->pushed)([...$c->operation('type.inconnu', ['tourId' => $elsewhere->id]), 'target' => ['type' => 'tour', 'id' => $elsewhere->id]]);
    $held = ($this->pushed)($c->prepare('C-1'), 'depot');
    $hold = ($this->hold)('package', $c->line('C-1')->package_id);

    expect(($this->retained)($free))->toBeFalse()->and(($this->retained)($held))->toBeTrue();

    $hold->update(['released_at' => now()]);

    expect(($this->retained)($held))->toBeFalse();
});

it('protège aussi de la suppression', function (): void {
    $c = $this->c;
    $row = ($this->pushed)($c->prepare('C-1'), 'depot', 400);
    ($this->hold)('package', $c->line('C-1')->package_id);

    $this->artisan('tricolis:mobile-retention')->assertSuccessful();

    expect($row->fresh())->not->toBeNull();
});

it('n’enregistre que des références résolues dans l’organisation : un faux identifiant n’en laisse aucune', function (): void {
    $c = $this->c;
    $foreign = MobileTours::tour($c->depot, 'T-AUTRE-ORG');
    $foreign->forceFill(['organization_id' => Organization::factory()->create()->id])->save();

    $row = ($this->pushed)($c->operation('type.inconnu', ['tourId' => $foreign->id, 'packageBarcode' => 'INCONNU', 'servicePackageId' => '01JZZZZZZZZZZZZZZZZZZZZZZZ']));
    $good = ($this->pushed)($c->prepare('C-1'), 'depot');
    $references = fn (MobileOperation $operation) => DB::table('mobile_operation_references')->where('mobile_operation_id', $operation->id)->pluck('entity_id', 'entity_type')->all();

    expect($references($row))->toBe([])
        ->and($references($good))->toMatchArray(['tour' => $c->tour->id, 'package' => $c->line('C-1')->package_id]);
});

it('efface les références avec l’opération', function (): void {
    $c = $this->c;
    $row = ($this->pushed)($c->prepare('C-1'), 'depot', 400);

    $this->artisan('tricolis:mobile-retention')->assertSuccessful();

    expect($row->fresh())->toBeNull()->and(DB::table('mobile_operation_references')->where('mobile_operation_id', $row->id)->count())->toBe(0);
});

it('n’anonymise pas la trace d’un refus portant sur un colis gelé', function (): void {
    $c = $this->c;
    $c->push('driver', [$c->deliver('C-1')]);
    $audit = AuditLog::where('action', 'mobile_operation.rejected')->sole();
    AuditLog::whereKey($audit->id)->update(['created_at' => now()->subDays(400)]);
    ($this->hold)('package', $c->line('C-1')->package_id);

    $this->artisan('tricolis:mobile-retention')->assertSuccessful();

    expect(json_encode($audit->fresh()->new_values))->not->toContain('anonymizedAt');
});
