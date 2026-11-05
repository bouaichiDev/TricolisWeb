<?php

use App\Modules\Orders\Actions\ChangeOrderStatus;
use App\Modules\Orders\Enums\OrderStatus;
use App\Modules\Orders\Models\Order;
use App\Modules\Orders\Services\OrderContentEngagement;
use App\Modules\PackageAnomalies\Models\PackageAnomaly;
use App\Modules\PackageAnomalies\Models\PackageAnomalyReintegration;
use App\Modules\Packages\Models\PackageOrderLine;
use App\Modules\Stock\Models\StockAdjustmentRequest;
use App\Modules\Stock\Models\StockMovement;
use App\Shared\Database\MorphMap;
use Illuminate\Support\Facades\DB;
use Tests\Support\PackageAnomalies;
use Tests\Support\StockAdjustments;

/**
 * Le solde reste juste dans tous les ordres d'événements. Une correction approuvée avant la confirmation tient lieu de sortie :
 * la commande ne retirera plus ces unités. Les réintégrer ensuite les laisserait au solde alors que le colis part.
 */
beforeEach(function (): void {
    $this->seed();
    $this->s = PackageAnomalies::scenario($this);
    $this->package = ($this->s->package)('B-1');
    $this->order = $this->package->order;
    $this->order->forceFill(['status' => OrderStatus::DRAFT])->save();
    $this->to = fn (OrderStatus $status): Order => app(ChangeOrderStatus::class)->execute(Order::findOrFail($this->order->id), $status, authUser(), reasonText: 'Décision', manual: false);
    $this->lost = function (): void {
        $id = PackageAnomalies::openManual($this->package);
        PackageAnomalies::note($id);
        PackageAnomalies::regularize($id)->assertOk();
        StockAdjustments::approve(StockAdjustmentRequest::where('status', 'pending')->sole())->assertOk();
    };
    $this->found = function (): PackageAnomaly {
        $id = PackageAnomalies::openManual($this->package, 'reappeared', 'Revu au quai');
        PackageAnomalies::admin()->postJson("/api/v1/package-anomalies/{$id}/found", ['reason' => 'Confirmé'])->assertOk();

        return PackageAnomaly::findOrFail($id);
    };
    $this->reintegrate = fn (PackageAnomaly $anomaly, object $link) => PackageAnomalies::admin()->postJson("/api/v1/package-anomalies/{$anomaly->id}/reintegrate", ['reason' => 'Retrouvé', 'stockLocationId' => $link->location->id]);
    $this->state = fn (PackageAnomaly $anomaly) => PackageAnomalies::admin()->getJson("/api/v1/package-anomalies/{$anomaly->id}")->assertOk()->json('data');
    $this->exits = fn (): int => StockMovement::where('source_entity_type', MorphMap::ORDER_LINE)->count();
    // Une ligne de 5 répartie sur deux colis : la perte de B-1 (2) laisse 3 à retirer à la confirmation.
    $this->shared = function (): object {
        $link = PackageAnomalies::linkToStock($this->package, '5', '10');
        PackageOrderLine::where('package_id', $this->package->id)->update(['quantity' => '2']);
        PackageOrderLine::create(['package_id' => ($this->s->package)('B-2')->id, 'order_line_id' => $link->line->id, 'quantity' => '3']);

        return $link;
    };
});

it('bout à bout : perdu, corrigé, commande confirmée, retrouvé : la réintégration est refusée, l’écran le dit, le solde reste juste au départ', function (): void {
    $link = PackageAnomalies::linkToStock($this->package, '2', '10');
    ($this->lost)();
    expect(StockAdjustments::balance($link->item, $link->location))->toBe('8.000');

    ($this->to)(OrderStatus::CONFIRMED);
    expect(($this->exits)())->toBe(0)->and(StockAdjustments::balance($link->item, $link->location))->toBe('8.000');

    $found = ($this->found)();
    $detail = ($this->state)($found);
    expect($detail['reintegration']['state'])->toBe('covered')->and($detail['reintegration']['articles'][0]['quantity'])->toBe('2.000')
        ->and($detail['availableActions'])->not->toContain('reintegrate');

    ($this->reintegrate)($found, $link)->assertConflict()->assertJsonPath('message', 'La commande de ce colis a été confirmée depuis la correction : celle-ci tient lieu de sortie de stock, rien ne se réintègre.');
    expect(StockAdjustments::balance($link->item, $link->location))->toBe('8.000')->and(PackageAnomalyReintegration::count())->toBe(0);

    // Le colis part : rien ne ressort, et il n'y a rien à ressortir.
    ($this->s->line)('B-1')->forceFill(['status' => 'delivered'])->save();
    expect(StockAdjustments::balance($link->item, $link->location))->toBe('8.000');
});

it('dans l’autre ordre : réintégré avant la confirmation, la commande retire toute la ligne', function (): void {
    $link = PackageAnomalies::linkToStock($this->package, '2', '10');
    ($this->lost)();
    ($this->reintegrate)(($this->found)(), $link)->assertOk();
    expect(StockAdjustments::balance($link->item, $link->location))->toBe('10.000');

    ($this->to)(OrderStatus::CONFIRMED);

    expect(StockAdjustments::balance($link->item, $link->location))->toBe('8.000')->and(($this->exits)())->toBe(1);
});

it('refuse aussi une ligne en partie sortie : la confirmation n’a retiré que le reste', function (): void {
    $link = ($this->shared)();
    ($this->lost)();
    ($this->to)(OrderStatus::CONFIRMED);
    expect(StockAdjustments::balance($link->item, $link->location))->toBe('5.000')->and(($this->exits)())->toBe(1);

    ($this->reintegrate)(($this->found)(), $link)->assertConflict();

    expect(StockAdjustments::balance($link->item, $link->location))->toBe('5.000');
});

it('refuse une ligne en partie sortie même revenue en brouillon : la reconfirmer ne retirerait plus rien', function (): void {
    $link = ($this->shared)();
    ($this->lost)();
    ($this->to)(OrderStatus::CONFIRMED);
    $this->order->fresh()->forceFill(['status' => OrderStatus::DRAFT])->save();

    ($this->reintegrate)(($this->found)(), $link)->assertConflict();

    expect(StockAdjustments::balance($link->item, $link->location))->toBe('5.000');
});

it('confirmée sans mouvement puis revenue en brouillon : réintégrer reste juste, la reconfirmation retire la ligne', function (): void {
    $link = PackageAnomalies::linkToStock($this->package, '2', '10');
    ($this->lost)();
    ($this->to)(OrderStatus::CONFIRMED);
    $this->order->fresh()->forceFill(['status' => OrderStatus::DRAFT])->save();

    ($this->reintegrate)(($this->found)(), $link)->assertOk();
    expect(StockAdjustments::balance($link->item, $link->location))->toBe('10.000');

    ($this->to)(OrderStatus::CONFIRMED);

    expect(StockAdjustments::balance($link->item, $link->location))->toBe('8.000');
});

it('commande annulée : rien ne ressortira ces unités, la réintégration passe', function (): void {
    $link = PackageAnomalies::linkToStock($this->package, '2', '10');
    ($this->lost)();
    ($this->to)(OrderStatus::CONFIRMED);
    ($this->to)(OrderStatus::CANCELLED);
    $found = ($this->found)();

    expect(($this->state)($found)['reintegration']['state'])->toBe('available');
    ($this->reintegrate)($found, $link)->assertOk();

    expect(StockAdjustments::balance($link->item, $link->location))->toBe('10.000');
});

it('engage la commande : son contenu ne se réécrit plus, un refus propre plutôt qu’une violation de clé', function (): void {
    $link = PackageAnomalies::linkToStock($this->package, '2', '10');
    ($this->lost)();
    ($this->reintegrate)(($this->found)(), $link)->assertOk();
    // Seule la réintégration engage encore la commande : ni tournée, ni constat de réception.
    DB::table('tour_stop_services')->whereIn('order_service_id', DB::table('order_services')->where('order_id', $this->order->id)->select('id'))->delete();
    DB::table('reception_packages')->whereIn('package_id', DB::table('packages')->where('order_id', $this->order->id)->select('id'))->delete();

    expect(app(OrderContentEngagement::class)->engaged([$this->order->id]))->toHaveKey($this->order->id);
});
