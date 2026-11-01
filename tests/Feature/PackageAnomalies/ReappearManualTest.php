<?php

use App\Modules\Audit\Models\AuditLog;
use App\Modules\Mobile\Sync\DepotStock;
use App\Modules\PackageAnomalies\Models\PackageAnomaly;
use App\Modules\Stock\Models\StockAdjustmentRequest;
use App\Modules\Stock\Models\StockLocation;
use App\Modules\Stock\Models\StockMovement;
use Illuminate\Support\Carbon;
use Tests\Support\PackageAnomalies;
use Tests\Support\StockAdjustments;

/**
 * Un colis régularisé sans ligne à confirmer (jamais parti en tournée, ou déjà clos) n'a pas de
 * passage par le dépôt pour réapparaître : le responsable ouvre « réapparu » à la main, et « retrouvé »
 * sur cette anomalie le rend au stock opérationnel. Le stock comptable n'est pas recrédité : l'écran
 * dit combien corriger, le geste reste explicite.
 */
beforeEach(function (): void {
    $this->seed();
    Carbon::setTestNow(now());
    $this->s = PackageAnomalies::scenario($this);
    $this->b2 = ($this->s->package)('B-2');
    $this->location = StockLocation::factory()->forDepot($this->s->tour->depot)->create();
    $this->b2->update(['current_stock_location_id' => $this->location->id]);
    $this->served = fn (): array => app(DepotStock::class)->atDepot($this->s->org->id, $this->s->tour->depot_id)->pluck('barcode')->all();
    $this->reappear = fn () => PackageAnomalies::admin()->postJson('/api/v1/package-anomalies', ['packageId' => $this->b2->id, 'type' => 'reappeared', 'reason' => 'Retrouvé en rayon']);
    $this->regularized = function (): string {
        $id = PackageAnomalies::openManual($this->b2);
        PackageAnomalies::note($id);
        PackageAnomalies::regularize($id)->assertOk();

        return $id;
    };
});

it('mène un colis régularisé sans ligne de retour jusqu’au stock opérationnel', function (): void {
    $id = ($this->regularized)();
    expect(($this->served)())->not->toContain('B-2');

    PackageAnomalies::admin()->getJson("/api/v1/package-anomalies/{$id}")->assertOk()->assertJsonPath('data.availableActions', ['reappear']);

    $reappeared = ($this->reappear)()->assertCreated()->assertJsonPath('data.type.code', 'reappeared')->assertJsonPath('data.source', 'manual')->json('data');
    expect(($this->served)())->not->toContain('B-2');
    PackageAnomalies::admin()->getJson("/api/v1/package-anomalies/{$id}")->assertOk()->assertJsonPath('data.availableActions', []);

    Carbon::setTestNow(now()->addMinute());
    PackageAnomalies::admin()->postJson("/api/v1/package-anomalies/{$reappeared['id']}/found", ['reason' => 'Contrôlé', 'stockLocationId' => $this->location->id])->assertOk()
        ->assertJsonPath('data.stock.operational.available', true)->assertJsonPath('data.stock.operational.heldByAnomaly', false);

    expect(($this->served)())->toContain('B-2');
    PackageAnomalies::admin()->getJson("/api/v1/package-anomalies/{$id}")->assertOk()->assertJsonPath('data.availableActions', []);
});

it('avec du stock : le colis revient, le solde reste corrigé, et l’écran dit combien corriger', function (): void {
    $link = PackageAnomalies::linkToStock($this->b2, '2', '10');
    ($this->regularized)();
    StockAdjustments::approve(StockAdjustmentRequest::sole())->assertOk();
    $movements = StockMovement::count();

    $reappeared = ($this->reappear)()->assertCreated()
        ->assertJsonPath('data.approvedRegularization.0.quantity', '2.000')->assertJsonPath('data.approvedRegularization.0.stockItemId', $link->item->id)->json('data');
    $found = PackageAnomalies::admin()->postJson("/api/v1/package-anomalies/{$reappeared['id']}/found", ['reason' => 'Contrôlé'])->assertOk()->json('data');

    expect($found['stock']['operational'])->toMatchArray(['available' => true, 'heldByAnomaly' => false])
        ->and($found['stock']['lines'][0])->toMatchArray(['state' => 'tracked', 'quantityOnHand' => '8.000', 'approvedQuantity' => '2.000'])
        ->and($found['approvedRegularization'][0])->toMatchArray(['stockItemId' => $link->item->id, 'quantity' => '2.000'])
        ->and(StockMovement::count())->toBe($movements)
        ->and(StockAdjustments::balance($link->item, $link->location))->toBe('8.000')
        ->and(AuditLog::where('action', 'package_anomaly.found')->sole()->new_values['approvedNotRecredited'])->toContain('2.000');
});

it('reprend les liens de la régularisation : une ligne encore attendue au retour se confirme', function (): void {
    $anomaly = PackageAnomalies::investigated($this, $this->s);
    PackageAnomalies::regularize($anomaly->id)->assertOk();
    $b1 = ($this->s->package)('B-1');

    $reappeared = PackageAnomalies::admin()->postJson('/api/v1/package-anomalies', ['packageId' => $b1->id, 'type' => 'reappeared', 'reason' => 'Revenu'])->assertCreated()->json('data');
    PackageAnomalies::admin()->postJson("/api/v1/package-anomalies/{$reappeared['id']}/found", ['reason' => 'Contrôlé'])->assertOk();

    expect(($this->s->line)('B-1')->status)->toBe('returned')->and($anomaly->fresh()->status)->toBe('regularized');
});

it('refuse « réapparu » sur un colis qui n’est pas régularisé, ou déjà réapparu', function (): void {
    ($this->reappear)()->assertStatus(409);

    $id = PackageAnomalies::openManual($this->b2);
    ($this->reappear)()->assertStatus(409);

    PackageAnomalies::note($id);
    PackageAnomalies::regularize($id)->assertOk();
    ($this->reappear)()->assertCreated();
    ($this->reappear)()->assertStatus(409);

    expect(PackageAnomaly::where('anomaly_type', 'reappeared')->count())->toBe(1);
});

it('exige packages.manage_anomalies', function (): void {
    ($this->regularized)();

    PackageAnomalies::memberWith(['packages.view_anomalies'])->postJson('/api/v1/package-anomalies', ['packageId' => $this->b2->id, 'type' => 'reappeared', 'reason' => 'Revenu'])->assertForbidden();
});

it('ne propose pas le geste une fois le colis revenu, et « réapparu » n’est pas un type ouvrable d’emblée', function (): void {
    $id = ($this->regularized)();
    $reappeared = ($this->reappear)()->assertCreated()->json('data.id');
    PackageAnomalies::admin()->postJson("/api/v1/package-anomalies/{$reappeared}/found", ['reason' => 'Contrôlé'])->assertOk();

    PackageAnomalies::admin()->getJson("/api/v1/package-anomalies/{$id}")->assertOk()->assertJsonPath('data.availableActions', []);
    expect(collect(PackageAnomalies::admin()->getJson('/api/v1/package-anomalies/settings')->assertOk()->json('data.manualTypes'))->pluck('code')->all())->not->toContain('reappeared');
});

it('un dépôt qui confirme un colis déjà régularisé, nouvelle anomalie ouverte, saisit quand même le responsable', function (): void {
    $anomaly = PackageAnomalies::investigated($this, $this->s);
    PackageAnomalies::regularize($anomaly->id)->assertOk();
    PackageAnomalies::openManual(($this->s->package)('B-1'));

    PackageAnomalies::operation($this, $this->s, 'depot', 'depot.return.confirm', ['packageBarcode' => 'B-1', 'condition' => 'ok']);

    expect(PackageAnomaly::where('anomaly_type', 'reappeared')->sole()->status)->toBe('open');
});
