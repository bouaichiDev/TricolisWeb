<?php

use App\Modules\PackageAnomalies\Models\PackageAnomaly;
use App\Modules\Stock\Actions\CreateStockMovementAction;
use App\Modules\Stock\DTOs\CreateStockMovementData;
use App\Modules\Stock\Enums\StockAdjustmentRequestStatus;
use App\Modules\Stock\Models\StockAdjustmentRequest;
use App\Modules\Stock\Models\StockLocation;
use App\Modules\Stock\Models\StockMovement;
use App\Shared\Support\AuditContext;
use Tests\Support\PackageAnomalies;
use Tests\Support\StockAdjustments;

/**
 * Une demande née d'une régularisation fige une cible absolue : si le stock a bougé depuis, l'appliquer
 * retirerait autre chose que le colis (réception de 50 : retire 52 ; sortie : un colis perdu ferait
 * monter le stock). L'approbation refuse donc (409), sans rien écrire : on rejette, puis on régularise
 * de nouveau sur le solde du moment. Les demandes ordinaires, elles, corrigent toujours vers la cible.
 */
beforeEach(function (): void {
    $this->seed();
    $this->s = PackageAnomalies::scenario($this);
    $this->package = ($this->s->package)('B-1');
    $this->receive = fn ($item, $location, string $quantity) => app(CreateStockMovementAction::class)->execute(
        new CreateStockMovementData($item->id, 'inbound', $quantity, destinationLocationId: $location->id), new AuditContext($this->s->org->id), now()->toDateTimeString(),
    );
    $this->pending = fn (): StockAdjustmentRequest => StockAdjustmentRequest::where('status', StockAdjustmentRequestStatus::PENDING->value)->sole();
});

it('refuse d’approuver après une réception, puis corrige sur le nouveau solde', function (): void {
    $link = PackageAnomalies::linkToStock($this->package, '2', '10');
    $anomaly = PackageAnomalies::investigated($this, $this->s);
    PackageAnomalies::regularize($anomaly->id)->assertOk();
    ($this->receive)($link->item, $link->location, '50');
    $movements = StockMovement::count();

    StockAdjustments::approve(($this->pending)())->assertStatus(409)
        ->assertJsonPath('message', 'Le stock a bougé depuis la demande : rejetez puis régularisez de nouveau.');

    expect(StockAdjustments::balance($link->item, $link->location))->toBe('60.000')->and(StockMovement::count())->toBe($movements)
        ->and(($this->pending)()->status)->toBe(StockAdjustmentRequestStatus::PENDING)->and($anomaly->fresh()->status)->toBe('regularization_pending');

    StockAdjustments::reject(($this->pending)())->assertOk();
    PackageAnomalies::regularize($anomaly->id)->assertOk();
    expect((string) ($this->pending)()->requested_quantity)->toBe('58.000');

    StockAdjustments::approve(($this->pending)())->assertOk();
    expect(StockAdjustments::balance($link->item, $link->location))->toBe('58.000')->and($anomaly->fresh()->status)->toBe('regularized');
});

it('refuse d’approuver après une sortie : un colis perdu ne fait jamais monter le stock', function (): void {
    $link = PackageAnomalies::linkToStock($this->package, '2', '10');
    $anomaly = PackageAnomalies::investigated($this, $this->s);
    PackageAnomalies::regularize($anomaly->id)->assertOk();
    StockAdjustments::withdraw($link->item, $link->location, '5');

    StockAdjustments::approve(($this->pending)())->assertStatus(409);

    expect(StockAdjustments::balance($link->item, $link->location))->toBe('5.000');
});

it('sur une demande « tout l’article », tout mouvement du total est une dérive', function (): void {
    $link = PackageAnomalies::linkToStock($this->package, '2', '10');
    $elsewhere = StockLocation::factory()->forDepot($this->package->order->depot)->create();
    ($this->receive)($link->item, $elsewhere, '4');
    $anomaly = PackageAnomalies::investigated($this, $this->s);
    PackageAnomalies::regularize($anomaly->id)->assertOk();
    expect(($this->pending)()->stock_location_id)->toBeNull();
    ($this->receive)($link->item, $elsewhere, '1');

    StockAdjustments::approve(($this->pending)(), ['stockLocationId' => $link->location->id])->assertStatus(409);

    expect(StockAdjustments::balance($link->item, $link->location))->toBe('10.000');
});

it('sur une demande à l’emplacement, ce qui bouge ailleurs n’est pas une dérive', function (): void {
    $link = PackageAnomalies::linkToStock($this->package, '2', '10');
    $this->package->update(['current_stock_location_id' => $link->location->id]);
    $elsewhere = StockLocation::factory()->forDepot($this->package->order->depot)->create();
    ($this->receive)($link->item, $elsewhere, '4');
    $anomaly = PackageAnomalies::investigated($this, $this->s);
    PackageAnomalies::regularize($anomaly->id)->assertOk();
    expect(($this->pending)()->stock_location_id)->toBe($link->location->id);
    ($this->receive)($link->item, $elsewhere, '1');

    StockAdjustments::approve(($this->pending)())->assertOk();

    expect(StockAdjustments::balance($link->item, $link->location))->toBe('8.000');
});

it('ne descend jamais sous zéro : l’emplacement choisi doit couvrir la correction', function (): void {
    $link = PackageAnomalies::linkToStock($this->package, '5', '10');
    $elsewhere = StockLocation::factory()->forDepot($this->package->order->depot)->create();
    ($this->receive)($link->item, $elsewhere, '1');
    $anomaly = PackageAnomalies::investigated($this, $this->s);
    PackageAnomalies::regularize($anomaly->id)->assertOk();

    StockAdjustments::approve(($this->pending)(), ['stockLocationId' => $elsewhere->id])->assertStatus(409);

    expect(StockAdjustments::balance($link->item, $elsewhere))->toBe('1.000');
});

it('une demande ordinaire corrige toujours vers la cible, même après dérive', function (): void {
    $link = PackageAnomalies::linkToStock($this->package, '2', '10');
    $request = PackageAnomalies::unrelatedRequest($link, $this->s->org->id);
    ($this->receive)($link->item, $link->location, '50');

    StockAdjustments::approve($request)->assertOk();

    expect(StockAdjustments::balance($link->item, $link->location))->toBe('9.000')->and(PackageAnomaly::count())->toBe(0);
});
