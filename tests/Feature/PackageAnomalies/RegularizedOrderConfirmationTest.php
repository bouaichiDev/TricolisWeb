<?php

use App\Modules\Orders\Actions\ChangeOrderStatus;
use App\Modules\Orders\Enums\OrderStatus;
use App\Modules\Orders\Models\Order;
use App\Modules\Packages\Models\PackageOrderLine;
use App\Modules\Stock\Contracts\OrderLineStockSettlements;
use App\Modules\Stock\Enums\StockAdjustmentRequestStatus;
use App\Modules\Stock\Models\StockAdjustmentRequest;
use App\Modules\Stock\Models\StockMovement;
use App\Shared\Database\MorphMap;
use Illuminate\Support\Facades\File;
use Illuminate\Validation\ValidationException;
use Tests\Support\PackageAnomalies;
use Tests\Support\StockAdjustments;

/**
 * `tracked` veut dire « commande pas encore confirmée » : une ligne régularisée approuvée est
 * déjà sortie du solde. La confirmation ne retire que ce qui reste, et l'idempotence par
 * mouvement de ligne de commande ne le voit pas : le planificateur doit le déduire.
 */
beforeEach(function (): void {
    $this->seed();
    $this->s = PackageAnomalies::scenario($this);
    $this->package = ($this->s->package)('B-1');
    $this->order = $this->package->order;
    $this->order->forceFill(['status' => OrderStatus::DRAFT])->save();
    $this->confirm = fn (array $locations = []): Order => app(ChangeOrderStatus::class)->execute(Order::findOrFail($this->order->id), OrderStatus::CONFIRMED, authUser(), stockLocations: $locations, manual: false);
    $this->lost = function (): void {
        $anomaly = PackageAnomalies::investigated($this, $this->s);
        PackageAnomalies::regularize($anomaly->id)->assertOk();
        StockAdjustments::approve(StockAdjustmentRequest::where('status', StockAdjustmentRequestStatus::PENDING->value)->sole())->assertOk();
    };
    $this->plan = fn () => PackageAnomalies::admin()->getJson("/api/v1/orders/{$this->order->id}/stock-plan")->assertOk()->json('data');
});

it('ne retire plus rien d’une ligne entièrement régularisée, et le dit au plan', function (): void {
    $link = PackageAnomalies::linkToStock($this->package, '2', '10');
    ($this->lost)();
    expect(StockAdjustments::balance($link->item, $link->location))->toBe('8.000');

    expect(collect(($this->plan)())->firstWhere('orderLineId', $link->line->id))->toMatchArray(['state' => 'regularized', 'quantity' => '0.000', 'regularizedQuantity' => '2.000']);

    ($this->confirm)();

    expect(StockAdjustments::balance($link->item, $link->location))->toBe('8.000')
        ->and(StockMovement::where('source_entity_type', MorphMap::ORDER_LINE)->count())->toBe(0);
});

it('confirme sans refus quand la régularisation a vidé le solde', function (): void {
    $link = PackageAnomalies::linkToStock($this->package, '2', '2');
    ($this->lost)();
    expect(StockAdjustments::balance($link->item, $link->location))->toBe('0.000');

    ($this->confirm)();

    expect(Order::findOrFail($this->order->id)->status)->toBe(OrderStatus::CONFIRMED)->and(StockAdjustments::balance($link->item, $link->location))->toBe('0.000');
});

it('retire ce qui reste d’une ligne partiellement régularisée', function (): void {
    $link = PackageAnomalies::linkToStock($this->package, '5', '10');
    PackageOrderLine::where('package_id', $this->package->id)->update(['quantity' => '2']);
    PackageOrderLine::create(['package_id' => ($this->s->package)('B-2')->id, 'order_line_id' => $link->line->id, 'quantity' => '3']);
    ($this->lost)();

    expect(collect(($this->plan)())->firstWhere('orderLineId', $link->line->id))->toMatchArray(['state' => 'resolved', 'quantity' => '3.000', 'regularizedQuantity' => '2.000']);

    ($this->confirm)();

    expect(StockAdjustments::balance($link->item, $link->location))->toBe('5.000')
        ->and((string) StockMovement::where('source_entity_type', MorphMap::ORDER_LINE)->sole()->quantity)->toBe('3.000');
});

it('une régularisation refusée ne déduit rien : la confirmation retire toute la ligne', function (): void {
    $link = PackageAnomalies::linkToStock($this->package, '2', '10');
    $anomaly = PackageAnomalies::investigated($this, $this->s);
    PackageAnomalies::regularize($anomaly->id)->assertOk();
    StockAdjustments::reject(StockAdjustmentRequest::sole())->assertOk();

    ($this->confirm)();

    expect(StockAdjustments::balance($link->item, $link->location))->toBe('8.000');
});

it('une ligne déjà sortie à la confirmation ne dépose toujours aucune demande', function (): void {
    $link = PackageAnomalies::linkToStock($this->package, '2', '10');
    ($this->confirm)();
    expect(StockAdjustments::balance($link->item, $link->location))->toBe('8.000');
    $anomaly = PackageAnomalies::investigated($this, $this->s);

    PackageAnomalies::regularize($anomaly->id)->assertOk()->assertJsonPath('data.status.code', 'regularized');

    expect(StockAdjustmentRequest::count())->toBe(0)->and(StockAdjustments::balance($link->item, $link->location))->toBe('8.000');
});

it('une demande en attente pendant la confirmation est refusée à l’approbation, jamais appliquée deux fois', function (): void {
    $link = PackageAnomalies::linkToStock($this->package, '2', '10');
    $anomaly = PackageAnomalies::investigated($this, $this->s);
    PackageAnomalies::regularize($anomaly->id)->assertOk();

    ($this->confirm)();
    expect(StockAdjustments::balance($link->item, $link->location))->toBe('8.000');

    StockAdjustments::approve(StockAdjustmentRequest::sole())->assertStatus(409);
    StockAdjustments::reject(StockAdjustmentRequest::sole())->assertOk();
    PackageAnomalies::regularize($anomaly->id)->assertOk()->assertJsonPath('data.status.code', 'regularized');

    expect(StockAdjustmentRequest::count())->toBe(1)->and(StockAdjustments::balance($link->item, $link->location))->toBe('8.000');
});

it('refuse toujours une ligne sans assez de stock, hors régularisation', function (): void {
    PackageAnomalies::linkToStock($this->package, '20', '10');

    ($this->confirm)();
})->throws(ValidationException::class);

it('le stock ne dépend pas des anomalies : un contrat, lié au démarrage', function (): void {
    expect(app(OrderLineStockSettlements::class))->toBeInstanceOf(OrderLineStockSettlements::class);

    $coupled = collect(File::allFiles(app_path('Modules/Stock')))->filter(fn ($file) => str_contains($file->getContents(), 'App\\Modules\\PackageAnomalies'));

    expect($coupled->map->getFilename()->values()->all())->toBe([]);
});
