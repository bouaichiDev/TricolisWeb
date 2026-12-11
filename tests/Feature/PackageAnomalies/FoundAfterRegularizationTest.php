<?php

use App\Modules\Audit\Models\AuditLog;
use App\Modules\PackageAnomalies\Models\PackageAnomaly;
use App\Modules\Stock\Enums\StockAdjustmentRequestStatus;
use App\Modules\Stock\Models\StockAdjustmentRequest;
use App\Modules\Stock\Models\StockMovement;
use Tests\Support\PackageAnomalies;
use Tests\Support\StockAdjustments;

/**
 * « Retrouvé » après une régularisation en partie approuvée : ce qui a été approuvé reste sorti du
 * solde. Rien n'est recrédité d'office (une correction reste un geste explicite et approuvé) : le
 * détail dit combien corriger, l'audit le retient. L'état constaté reste à l'audit quel que soit le chemin.
 */
beforeEach(function (): void {
    $this->seed();
    $this->s = PackageAnomalies::scenario($this);
    $this->package = ($this->s->package)('B-1');
    $this->found = fn (PackageAnomaly $anomaly, array $payload = ['reason' => 'Retrouvé derrière le rack']) => PackageAnomalies::admin()->postJson("/api/v1/package-anomalies/{$anomaly->id}/found", $payload);
});

it('dit, avant et après, ce qui a déjà été retiré ; ne recrédite rien ; annule la demande sœur', function (): void {
    $first = PackageAnomalies::linkToStock($this->package, '2', '10');
    $second = PackageAnomalies::linkToStock($this->package, '1', '5');
    $anomaly = PackageAnomalies::investigated($this, $this->s);
    PackageAnomalies::regularize($anomaly->id)->assertOk();
    $byItem = StockAdjustmentRequest::all()->keyBy('stock_item_id');
    StockAdjustments::approve($byItem[$first->item->id])->assertOk();
    $movements = StockMovement::count();

    PackageAnomalies::admin()->getJson("/api/v1/package-anomalies/{$anomaly->id}")->assertOk()
        ->assertJsonCount(1, 'data.approvedRegularization')->assertJsonPath('data.approvedRegularization.0.stockItemId', $first->item->id)
        ->assertJsonPath('data.approvedRegularization.0.articleCode', $first->item->article_code)->assertJsonPath('data.approvedRegularization.0.quantity', '2.000');

    ($this->found)($anomaly)->assertOk()->assertJsonPath('data.approvedRegularization.0.quantity', '2.000');

    expect($byItem[$second->item->id]->fresh()->status)->toBe(StockAdjustmentRequestStatus::REJECTED)
        ->and(StockMovement::count())->toBe($movements)
        ->and(StockAdjustments::balance($first->item, $first->location))->toBe('8.000')
        ->and(StockAdjustments::balance($second->item, $second->location))->toBe('5.000')
        ->and(AuditLog::where('action', 'package_anomaly.found')->sole()->new_values['approvedNotRecredited'])->toBe("{$first->item->article_code} : 2.000");
});

it('n’annonce rien quand rien n’a été retiré', function (): void {
    PackageAnomalies::linkToStock($this->package, '2', '10');
    $anomaly = PackageAnomalies::investigated($this, $this->s);

    ($this->found)($anomaly)->assertOk()->assertJsonPath('data.approvedRegularization', []);

    expect(AuditLog::where('action', 'package_anomaly.found')->sole()->new_values)->not->toHaveKey('approvedNotRecredited')->not->toHaveKey('condition');
});

it('« réapparu » retrouvé dit aussi ce que l’anomalie précédente a retiré', function (): void {
    $link = PackageAnomalies::linkToStock($this->package, '2', '10');
    $anomaly = PackageAnomalies::investigated($this, $this->s);
    PackageAnomalies::regularize($anomaly->id)->assertOk();
    StockAdjustments::approve(StockAdjustmentRequest::sole())->assertOk();
    PackageAnomalies::operation($this, $this->s, 'depot', 'depot.return.confirm', ['packageBarcode' => 'B-1', 'condition' => 'ok']);

    ($this->found)(PackageAnomaly::where('anomaly_type', 'reappeared')->sole())->assertOk()->assertJsonPath('data.approvedRegularization.0.quantity', '2.000');

    expect(StockAdjustments::balance($link->item, $link->location))->toBe('8.000');
});

it('confirmé au dépôt, le responsable tranche : sa décision retient aussi ce qui n’est pas recrédité', function (): void {
    $first = PackageAnomalies::linkToStock($this->package, '2', '10');
    PackageAnomalies::linkToStock($this->package, '1', '5');
    $anomaly = PackageAnomalies::investigated($this, $this->s);
    PackageAnomalies::regularize($anomaly->id)->assertOk();
    StockAdjustments::approve(StockAdjustmentRequest::where('stock_item_id', $first->item->id)->sole())->assertOk();

    PackageAnomalies::operation($this, $this->s, 'depot', 'depot.return.confirm', ['packageBarcode' => 'B-1', 'condition' => 'ok']);

    expect($anomaly->fresh()->status)->not->toBe('found');
    PackageAnomalies::admin()->postJson("/api/v1/package-anomalies/{$anomaly->id}/found", ['reason' => 'Revenu au dépôt', 'condition' => 'ok'])->assertOk();

    expect($anomaly->fresh()->status)->toBe('found')
        ->and(AuditLog::where('action', 'package_anomaly.found')->sole()->new_values)->toMatchArray(['via' => 'back_office', 'condition' => 'ok', 'approvedNotRecredited' => "{$first->item->article_code} : 2.000"]);
});

it('garde l’état constaté à l’audit hors du chemin de confirmation', function (): void {
    $id = PackageAnomalies::openManual(($this->s->package)('B-2'));

    PackageAnomalies::admin()->postJson("/api/v1/package-anomalies/{$id}/found", ['reason' => 'Retrouvé écrasé', 'condition' => 'damaged'])->assertOk();

    expect(AuditLog::where('action', 'package_anomaly.found')->sole()->new_values)->toMatchArray(['condition' => 'damaged'])
        ->and(PackageAnomaly::where('anomaly_type', 'damaged')->count())->toBe(0);
});
