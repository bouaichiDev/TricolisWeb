<?php

use App\Modules\Audit\Models\AuditLog;
use App\Modules\PackageAnomalies\Models\PackageAnomaly;
use App\Modules\PackageAnomalies\Models\PackageAnomalyAdjustment;
use App\Modules\Packages\Models\PackageOrderLine;
use App\Modules\Stock\Enums\StockAdjustmentRequestStatus;
use App\Modules\Stock\Models\StockAdjustmentRequest;
use App\Modules\Stock\Models\StockBalance;
use Tests\Support\PackageAnomalies;
use Tests\Support\StockAdjustments;

/**
 * Un colis physique ne se compte qu'une fois : ce qui a été approuvé se lit sur toutes les
 * anomalies du colis, par ligne de commande. Plusieurs colis peuvent porter le même article :
 * la déduction est donc par colis, jamais par article.
 */
beforeEach(function (): void {
    $this->seed();
    $this->s = PackageAnomalies::scenario($this);
    $this->package = ($this->s->package)('B-1');
    $this->other = ($this->s->package)('B-2');
    $this->pending = fn (): StockAdjustmentRequest => StockAdjustmentRequest::where('status', StockAdjustmentRequestStatus::PENDING->value)->sole();
});

it('un colis régularisé, réapparu puis régularisé de nouveau, ne sort pas une seconde fois', function (): void {
    $link = PackageAnomalies::linkToStock($this->package, '2', '10');
    $anomaly = PackageAnomalies::investigated($this, $this->s);
    PackageAnomalies::regularize($anomaly->id)->assertOk();
    StockAdjustments::approve(StockAdjustmentRequest::sole())->assertOk();
    expect(StockAdjustments::balance($link->item, $link->location))->toBe('8.000');

    PackageAnomalies::operation($this, $this->s, 'depot', 'depot.return.confirm', ['packageBarcode' => 'B-1', 'condition' => 'ok']);
    $reappeared = PackageAnomaly::where('anomaly_type', 'reappeared')->sole();
    PackageAnomalies::note($reappeared->id);

    PackageAnomalies::regularize($reappeared->id, 'Inutilisable')->assertOk()->assertJsonPath('data.status.code', 'regularized');

    expect(StockAdjustmentRequest::count())->toBe(1)->and(StockAdjustments::balance($link->item, $link->location))->toBe('8.000');
});

it('une nouvelle anomalie à la main sur un colis déjà régularisé ne retire rien de plus', function (string $type): void {
    $link = PackageAnomalies::linkToStock($this->package, '2', '10');
    $anomaly = PackageAnomalies::investigated($this, $this->s);
    PackageAnomalies::regularize($anomaly->id)->assertOk();
    StockAdjustments::approve(StockAdjustmentRequest::sole())->assertOk();

    $second = PackageAnomalies::openManual($this->package, $type);
    PackageAnomalies::note($second);
    PackageAnomalies::regularize($second)->assertOk()->assertJsonPath('data.status.code', 'regularized');

    expect(StockAdjustmentRequest::count())->toBe(1)->and(StockAdjustments::balance($link->item, $link->location))->toBe('8.000');
})->with(['missing', 'damaged']);

it('deux colis du même article sortent chacun leur quantité', function (): void {
    $link = PackageAnomalies::linkToStock($this->package, '2', '10');
    PackageAnomalies::shareItem($this->other, $link, '3');
    $first = PackageAnomalies::investigated($this, $this->s);
    PackageAnomalies::regularize($first->id)->assertOk();
    StockAdjustments::approve(StockAdjustmentRequest::sole())->assertOk();

    $second = PackageAnomalies::openManual($this->other);
    PackageAnomalies::note($second);
    PackageAnomalies::regularize($second)->assertOk()->assertJsonPath('data.status.code', 'regularization_pending');
    expect((string) ($this->pending)()->requested_quantity)->toBe('5.000');

    StockAdjustments::approve(($this->pending)())->assertOk();

    expect(StockAdjustments::balance($link->item, $link->location))->toBe('5.000');
});

it('une même ligne de commande répartie sur deux colis se déduit colis par colis', function (): void {
    $link = PackageAnomalies::linkToStock($this->package, '5', '10');
    PackageOrderLine::where('package_id', $this->package->id)->update(['quantity' => '2']);
    PackageOrderLine::create(['package_id' => $this->other->id, 'order_line_id' => $link->line->id, 'quantity' => '3']);
    $first = PackageAnomalies::investigated($this, $this->s);
    PackageAnomalies::regularize($first->id)->assertOk();
    StockAdjustments::approve(StockAdjustmentRequest::sole())->assertOk();

    $second = PackageAnomalies::openManual($this->other);
    PackageAnomalies::note($second);
    PackageAnomalies::regularize($second)->assertOk();
    StockAdjustments::approve(($this->pending)())->assertOk();

    expect(StockAdjustments::balance($link->item, $link->location))->toBe('5.000');
});

it('retient le colis, la ligne et la quantité ; deux lignes du même article font une seule demande', function (): void {
    $link = PackageAnomalies::linkToStock($this->package, '2', '10');
    $sister = PackageAnomalies::shareItem($this->package, $link, '1');
    $anomaly = PackageAnomalies::investigated($this, $this->s);

    PackageAnomalies::regularize($anomaly->id)->assertOk();

    $request = StockAdjustmentRequest::sole();
    $rows = PackageAnomalyAdjustment::orderBy('quantity')->get();

    expect((string) $request->requested_quantity)->toBe('7.000')
        ->and($rows->pluck('package_id')->unique()->all())->toBe([$this->package->id])
        ->and($rows->pluck('stock_adjustment_request_id')->unique()->all())->toBe([$request->id])
        ->and($rows->map(fn ($row) => [$row->order_line_id, (string) $row->quantity])->all())->toBe([[$sister->id, '1.000'], [$link->line->id, '2.000']]);
});

it('ne redemande que ce qui reste quand la quantité du colis a augmenté depuis', function (): void {
    $link = PackageAnomalies::linkToStock($this->package, '2', '10');
    $anomaly = PackageAnomalies::investigated($this, $this->s);
    PackageAnomalies::regularize($anomaly->id)->assertOk();
    StockAdjustments::approve(StockAdjustmentRequest::sole())->assertOk();
    PackageOrderLine::where('package_id', $this->package->id)->update(['quantity' => '3']);

    $second = PackageAnomalies::openManual($this->package);
    PackageAnomalies::note($second);
    PackageAnomalies::regularize($second)->assertOk();

    expect((string) ($this->pending)()->requested_quantity)->toBe('7.000')
        ->and(StockAdjustments::balance($link->item, $link->location))->toBe('8.000');
});

it('une décision finale après un refus ne prétend pas avoir bougé le stock', function (): void {
    $link = PackageAnomalies::linkToStock($this->package, '2', '10');
    $anomaly = PackageAnomalies::investigated($this, $this->s);
    PackageAnomalies::regularize($anomaly->id)->assertOk();
    StockAdjustments::reject(StockAdjustmentRequest::sole())->assertOk();
    StockBalance::where('stock_item_id', $link->item->id)->update(['quantity' => 0, 'available_quantity' => 0]);

    PackageAnomalies::regularize($anomaly->id)->assertOk()->assertJsonPath('data.status.code', 'regularized');

    expect(AuditLog::where('action', 'package_anomaly.regularized')->sole()->new_values)->toMatchArray(['stockEffect' => 'none']);
});

it('refuse une seconde décision tant qu’une demande du même colis attend', function (): void {
    $link = PackageAnomalies::linkToStock($this->package, '2', '10');
    $anomaly = PackageAnomalies::investigated($this, $this->s);
    PackageAnomalies::regularize($anomaly->id)->assertOk();

    $damaged = PackageAnomalies::openManual($this->package, 'damaged');
    PackageAnomalies::note($damaged);
    PackageAnomalies::regularize($damaged)->assertStatus(409);

    expect(StockAdjustmentRequest::count())->toBe(1)->and(StockAdjustments::balance($link->item, $link->location))->toBe('10.000');
});
