<?php

use App\Http\Resources\Api\V1\Customer\Stock\CustomerStockAdjustmentRequestResource;
use App\Http\Resources\Api\V1\Customer\Stock\CustomerStockMovementResource;
use App\Modules\PackageAnomalies\Models\PackageAnomaly;
use App\Modules\Stock\Models\StockAdjustmentRequest;
use App\Modules\Stock\Models\StockMovement;
use Illuminate\Http\Request;
use Tests\Support\PackageAnomalies;
use Tests\Support\StockAdjustments;

/**
 * Une demande née d'une régularisation reste visible au portail (elle porte sur le stock du client),
 * mais en texte neutre : ni code-barres, ni identifiant d'anomalie, ni motif d'enquête. Le back-office,
 * lui, retrouve son origine sur la fiche de la demande.
 */
beforeEach(function (): void {
    $this->seed();
    $this->s = PackageAnomalies::scenario($this);
    $this->package = ($this->s->package)('B-1');
    $this->portal = fn (StockAdjustmentRequest $request): string => json_encode((new CustomerStockAdjustmentRequestResource($request->fresh(['stockItem', 'stockLocation.depot'])))->toArray(new Request), JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE);
    $this->link = PackageAnomalies::linkToStock($this->package, '2', '10');
    $this->anomaly = PackageAnomalies::investigated($this, $this->s);
    PackageAnomalies::regularize($this->anomaly->id, 'Perdu : enquête chauffeur Marc')->assertOk();
    $this->request = StockAdjustmentRequest::sole();
});

it('n’expose au client ni code-barres, ni anomalie, ni motif, avant toute décision', function (): void {
    $view = ($this->portal)($this->request);

    expect($view)->not->toContain('B-1')->not->toContain($this->anomaly->id)->not->toContain('Marc')->not->toContain('nomalie')
        ->and(mb_strtolower($this->request->reason))->not->toContain('colis')
        ->and($view)->toContain('"displayedQuantity":"10.000"')->toContain('"requestedQuantity":"8.000"');
});

it('reste neutre quand le colis est retrouvé', function (): void {
    PackageAnomalies::admin()->postJson("/api/v1/package-anomalies/{$this->anomaly->id}/found", ['reason' => 'Retrouvé chez Marc'])->assertOk();

    expect(mb_strtolower(($this->portal)($this->request)))->not->toContain('colis')->not->toContain('retrouvé')->not->toContain('marc')->not->toContain('anomalie');
});

it('reste neutre quand une demande sœur est annulée par le refus d’une autre', function (): void {
    StockAdjustments::reject($this->request)->assertOk();
    $second = PackageAnomalies::linkToStock($this->package, '1', '5');
    PackageAnomalies::regularize($this->anomaly->id)->assertOk();
    $pending = StockAdjustmentRequest::where('stock_item_id', $second->item->id)->sole();
    StockAdjustments::reject(StockAdjustmentRequest::where('stock_item_id', $this->link->item->id)->latest('id')->first())->assertOk();

    expect(mb_strtolower(($this->portal)($pending)))->not->toContain('colis')->not->toContain('anomalie')->not->toContain('régularis');
});

it('le mouvement au portail ne cite que la demande', function (): void {
    StockAdjustments::approve($this->request)->assertOk();

    $view = (new CustomerStockMovementResource(StockMovement::where('source_entity_id', $this->request->id)->sole()))->toArray(new Request);

    expect($view['sourceEntityType'])->toBe('stock_adjustment_request')->and($view['sourceEntityId'])->toBe($this->request->id)
        ->and(json_encode($view, JSON_THROW_ON_ERROR))->not->toContain($this->anomaly->id);
});

it('le back-office retrouve l’origine sur la fiche de la demande ; une demande ordinaire n’en a pas', function (): void {
    StockAdjustments::internal()->getJson("/api/v1/stock-adjustment-requests/{$this->request->id}")->assertOk()
        ->assertJsonPath('data.origin.anomalyId', $this->anomaly->id)->assertJsonPath('data.origin.barcode', 'B-1');

    $other = PackageAnomalies::linkToStock(($this->s->package)('B-2'), '1', '5');
    $plain = PackageAnomalies::unrelatedRequest($other, $this->s->org->id);
    StockAdjustments::internal()->getJson("/api/v1/stock-adjustment-requests/{$plain->id}")->assertOk()->assertJsonPath('data.origin', null);

    expect(PackageAnomaly::whereKey($this->anomaly->id)->exists())->toBeTrue();
});
