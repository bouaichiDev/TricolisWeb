<?php

use App\Modules\Audit\Models\AuditLog;
use App\Modules\PackageAnomalies\Models\PackageAnomaly;
use App\Modules\Stock\Models\StockLocation;
use App\Modules\Stock\Models\StockMovement;
use App\Modules\Tours\Models\TourReturnLine;
use Tests\Support\PackageAnomalies;

/**
 * « Retrouvé » : le responsable confirme au back-office, par la même action que le
 * dépôt (`ConfirmReturnedPackage`), pour que la chaîne de garde, l'audit et la vue
 * du stock restent à un seul endroit ; ou le dépôt confirme sur l'appareil, et
 * l'anomalie se résout toute seule.
 */
beforeEach(function (): void {
    $this->seed();
    $this->s = PackageAnomalies::scenario($this);
    PackageAnomalies::closeWithMissing($this, $this->s);
    $this->anomaly = PackageAnomaly::sole();
    $this->found = fn (array $payload = ['reason' => 'Retrouvé derrière le rack']) => PackageAnomalies::admin()->postJson("/api/v1/package-anomalies/{$this->anomaly->id}/found", $payload);
});

it('confirme au back-office : chaîne de garde, ligne de retour et audit passent par la confirmation du dépôt', function (): void {
    $location = StockLocation::factory()->forDepot($this->s->tour->depot)->create(['location_code' => 'Q-01']);

    ($this->found)(['reason' => 'Retrouvé derrière le rack', 'stockLocationId' => $location->id])->assertOk()
        ->assertJsonPath('data.status.code', 'found')->assertJsonPath('data.resolution', 'Retrouvé derrière le rack')
        ->assertJsonPath('data.resolvedBy.id', authUser()->id)->assertJsonPath('data.availableActions', []);

    $anomaly = $this->anomaly->fresh();
    $line = TourReturnLine::sole();
    $audit = AuditLog::where('action', 'package_anomaly.found')->sole();

    expect($anomaly->status)->toBe('found')->and($anomaly->resolved_at)->not->toBeNull()->and($anomaly->stock_location_id)->toBe($location->id)
        ->and(($this->s->line)('B-1')->status)->toBe('returned')
        ->and(($this->s->package)('B-1')->current_stock_location_id)->toBe($location->id)
        ->and($line->confirmed_at)->not->toBeNull()->and($line->confirm_condition)->toBe('ok')->and($line->stock_location_id)->toBe($location->id)
        ->and(AuditLog::where('action', 'order_service_package.returned')->sole()->new_values)->toMatchArray(['afterReconciliation' => true, 'reason' => 'Retrouvé derrière le rack'])
        ->and(AuditLog::where('action', 'package.stored')->sole()->new_values)->toMatchArray(['locationId' => $location->id])
        ->and($audit->old_values)->toBe(['status' => 'open'])
        ->and($audit->new_values)->toMatchArray(['status' => 'found', 'via' => 'back_office', 'reason' => 'Retrouvé derrière le rack', 'stockLocationId' => $location->id]);
});

it('range à l’emplacement un colis dont la ligne n’est plus à confirmer', function (): void {
    ($this->s->line)('B-1')->forceFill(['status' => 'returned'])->save();
    $location = StockLocation::factory()->forDepot($this->s->tour->depot)->create();

    ($this->found)(['reason' => 'Retrouvé en rayon', 'stockLocationId' => $location->id])->assertOk();

    expect(($this->s->package)('B-1')->current_stock_location_id)->toBe($location->id)
        ->and(AuditLog::where('action', 'package.stored')->count())->toBe(1)
        ->and(AuditLog::where('action', 'order_service_package.returned')->count())->toBe(0);
});

it('refuse un emplacement d’un autre dépôt, exige un motif, et ne rejoue pas une anomalie close', function (): void {
    $elsewhere = StockLocation::factory()->create();

    ($this->found)(['reason' => 'Retrouvé', 'stockLocationId' => $elsewhere->id])->assertUnprocessable();
    ($this->found)(['reason' => ' '])->assertUnprocessable()->assertJsonValidationErrors('reason');
    ($this->found)(['reason' => 'Retrouvé', 'condition' => 'inconnu'])->assertUnprocessable()->assertJsonValidationErrors('condition');
    expect($this->anomaly->fresh()->status)->toBe('open')->and(($this->s->line)('B-1')->status)->toBe('loaded');

    ($this->found)()->assertOk();
    ($this->found)()->assertStatus(409);
});

it('un colis retrouvé abîmé ouvre aussitôt son anomalie « endommagé »', function (): void {
    ($this->found)(['reason' => 'Retrouvé écrasé', 'condition' => 'damaged'])->assertOk();

    expect(PackageAnomaly::where('anomaly_type', 'damaged')->sole()->only(['status', 'reason']))->toBe(['status' => 'open', 'reason' => 'Retrouvé écrasé'])
        ->and($this->anomaly->fresh()->status)->toBe('found');
});

it('se résout seule quand le dépôt confirme sur l’appareil', function (): void {
    [$confirmed] = PackageAnomalies::operation($this, $this->s, 'depot', 'depot.return.confirm', ['packageBarcode' => 'B-1', 'condition' => 'ok']);
    $anomaly = $this->anomaly->fresh();

    expect($confirmed['result'])->toBe('accepted')->and($anomaly->status)->toBe('found')->and($anomaly->resolved_at)->not->toBeNull()
        ->and($anomaly->resolved_by)->not->toBeNull()->and($anomaly->resolution)->toBe('Confirmé au dépôt.')
        ->and(AuditLog::where('action', 'package_anomaly.found')->sole()->new_values)->toMatchArray(['via' => 'depot_confirm'])
        ->and(AuditLog::where('action', 'order_service_package.returned')->count())->toBe(1);
});

it('retrouvé ne crée aucun mouvement de stock', function (): void {
    PackageAnomalies::linkToStock(($this->s->package)('B-1'));
    $movements = StockMovement::count();

    ($this->found)()->assertOk();

    expect(StockMovement::count())->toBe($movements);
});

it('se résout sans toucher à sa ligne si le colis a été livré entre-temps', function (): void {
    ($this->s->line)('B-1')->forceFill(['status' => 'delivered'])->save();

    ($this->found)(['reason' => 'Livré, preuve reçue'])->assertOk()->assertJsonPath('data.status.code', 'found');

    expect(($this->s->line)('B-1')->status)->toBe('delivered')->and(TourReturnLine::sole()->confirmed_at)->toBeNull();
});
