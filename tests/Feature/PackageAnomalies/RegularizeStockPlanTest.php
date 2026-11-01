<?php

use App\Modules\Audit\Models\AuditLog;
use App\Modules\PackageAnomalies\Models\PackageAnomaly;
use App\Modules\Stock\Enums\StockAdjustmentRequestStatus;
use App\Modules\Stock\Models\StockAdjustmentRequest;
use App\Modules\Stock\Models\StockBalance;
use App\Modules\Stock\Models\StockMovement;
use Tests\Support\PackageAnomalies;
use Tests\Support\StockAdjustments;

/**
 * Ce que la régularisation demande au stock, article par article : rien pour un article déjà
 * sorti ou sans solde, jamais une cible négative, une demande par article. Ici, une seule anomalie :
 * « jamais deux fois » à travers plusieurs anomalies du colis se prouve à `RegularizeAcrossAnomaliesTest`.
 */
beforeEach(function (): void {
    $this->seed();
    $this->s = PackageAnomalies::scenario($this);
    $this->package = ($this->s->package)('B-1');
    $this->regularize = fn (PackageAnomaly $anomaly, array $payload = ['reason' => 'Perdu : décision du responsable']) => PackageAnomalies::admin()->postJson("/api/v1/package-anomalies/{$anomaly->id}/regularize", $payload);
});

it('un article déjà sorti à la confirmation de la commande n’est pas sorti deux fois', function (): void {
    $link = PackageAnomalies::linkToStock($this->package, '2', '10');
    PackageAnomalies::consume($link, $this->s->org->id);
    $anomaly = PackageAnomalies::investigated($this, $this->s);
    $movements = StockMovement::count();

    ($this->regularize)($anomaly)->assertOk()->assertJsonPath('data.status.code', 'regularized');

    $audit = AuditLog::where('action', 'package_anomaly.regularized')->sole()->new_values;

    expect(StockAdjustmentRequest::count())->toBe(0)->and(StockMovement::count())->toBe($movements)
        ->and((string) StockBalance::where('stock_item_id', $link->item->id)->value('quantity'))->toBe('8.000')
        ->and($audit)->toMatchArray(['stockEffect' => 'none'])->and($audit['stockLines'][0])->toMatchArray(['state' => 'consumed']);
});

it('ne redemande rien sur un article suivi sans aucun solde : il n’y a rien à retirer', function (): void {
    $link = PackageAnomalies::linkToStock($this->package, '2', '10');
    StockBalance::where('stock_item_id', $link->item->id)->update(['quantity' => 0, 'available_quantity' => 0]);
    $anomaly = PackageAnomalies::investigated($this, $this->s);

    ($this->regularize)($anomaly)->assertOk()->assertJsonPath('data.status.code', 'regularized');

    expect(StockAdjustmentRequest::count())->toBe(0);
});

it('corrige vers zéro, sans quantité négative, quand le stock est plus bas que le colis', function (): void {
    PackageAnomalies::linkToStock($this->package, '5', '3');
    $anomaly = PackageAnomalies::investigated($this, $this->s);

    ($this->regularize)($anomaly)->assertOk();

    expect((string) StockAdjustmentRequest::sole()->requested_quantity)->toBe('0.000');
});

it('un colis de deux articles dépose une demande par article, et n’est final qu’une fois toutes approuvées', function (): void {
    $first = PackageAnomalies::linkToStock($this->package, '2', '10');
    $second = PackageAnomalies::linkToStock($this->package, '1', '5');
    $anomaly = PackageAnomalies::investigated($this, $this->s);

    ($this->regularize)($anomaly)->assertOk();
    $requests = StockAdjustmentRequest::orderBy('requested_quantity')->get();
    expect($requests)->toHaveCount(2);

    StockAdjustments::approve($requests[0])->assertOk();
    expect($anomaly->fresh()->status)->toBe('regularization_pending');

    StockAdjustments::approve($requests[1])->assertOk();
    expect($anomaly->fresh()->status)->toBe('regularized')
        ->and(StockAdjustments::balance($first->item, $first->location))->toBe('8.000')
        ->and(StockAdjustments::balance($second->item, $second->location))->toBe('4.000');
});

it('un refus retire les demandes sœurs ; la décision suivante ne redemande pas ce qui a été approuvé', function (): void {
    $first = PackageAnomalies::linkToStock($this->package, '2', '10');
    $second = PackageAnomalies::linkToStock($this->package, '1', '5');
    $third = PackageAnomalies::linkToStock($this->package, '1', '4');
    $anomaly = PackageAnomalies::investigated($this, $this->s);
    ($this->regularize)($anomaly)->assertOk();
    $byItem = StockAdjustmentRequest::all()->keyBy('stock_item_id');
    StockAdjustments::approve($byItem[$first->item->id])->assertOk();
    StockAdjustments::reject($byItem[$second->item->id])->assertOk();

    expect($anomaly->fresh()->status)->toBe('investigating')
        ->and($byItem[$third->item->id]->fresh()->status)->toBe(StockAdjustmentRequestStatus::REJECTED);

    ($this->regularize)($anomaly->fresh())->assertOk();
    $pending = StockAdjustmentRequest::where('status', StockAdjustmentRequestStatus::PENDING->value)->get();
    expect($pending->pluck('stock_item_id')->sort()->values()->all())->toBe(collect([$second->item->id, $third->item->id])->sort()->values()->all())
        ->and(StockAdjustments::balance($first->item, $first->location))->toBe('8.000');

    $pending->each(fn (StockAdjustmentRequest $request) => StockAdjustments::approve($request)->assertOk());
    expect($anomaly->fresh()->status)->toBe('regularized')->and(StockAdjustments::balance($first->item, $first->location))->toBe('8.000');
});
