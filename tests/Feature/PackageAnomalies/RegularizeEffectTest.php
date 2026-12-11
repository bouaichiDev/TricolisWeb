<?php

use App\Modules\Stock\Models\StockAdjustmentRequest;
use App\Modules\Stock\Models\StockBalance;
use Tests\Support\PackageAnomalies;
use Tests\Support\StockAdjustments;

/**
 * Régulariser est irréversible : avant de décider, le détail dit ce que le geste fera, article par
 * article, en lisant les mêmes règles que le geste (`request` : une demande part ; `final` : rien
 * à corriger, la décision est définitive).
 */
beforeEach(function (): void {
    $this->seed();
    $this->s = PackageAnomalies::scenario($this);
    $this->package = ($this->s->package)('B-1');
    $this->effect = fn (string $id) => PackageAnomalies::admin()->getJson("/api/v1/package-anomalies/{$id}")->assertOk()->json('data.regularizeEffect');
});

it('annonce une demande pour un article encore au solde', function (): void {
    $link = PackageAnomalies::linkToStock($this->package, '2', '10');
    $anomaly = PackageAnomalies::investigated($this, $this->s);

    $effect = ($this->effect)($anomaly->id);

    expect($effect['outcome'])->toBe('request')->and($effect['refusal'])->toBeNull()
        ->and($effect['articles'][0])->toMatchArray(['stockItemId' => $link->item->id, 'quantity' => '2.000', 'effect' => 'request', 'cause' => 'corrects', 'onHand' => '10.000', 'target' => '8.000']);
});

it('annonce une décision finale pour un article suivi sans solde', function (): void {
    $link = PackageAnomalies::linkToStock($this->package, '2', '10');
    StockBalance::where('stock_item_id', $link->item->id)->update(['quantity' => 0, 'available_quantity' => 0]);
    $anomaly = PackageAnomalies::investigated($this, $this->s);

    $effect = ($this->effect)($anomaly->id);

    expect($effect['outcome'])->toBe('final')->and($effect['articles'][0])->toMatchArray(['effect' => 'final', 'cause' => 'no_balance']);
});

it('annonce une décision finale pour un article déjà corrigé, déjà sorti, ou non suivi', function (): void {
    $link = PackageAnomalies::linkToStock($this->package, '2', '10');
    $anomaly = PackageAnomalies::investigated($this, $this->s);
    PackageAnomalies::regularize($anomaly->id)->assertOk();
    StockAdjustments::approve(StockAdjustmentRequest::sole())->assertOk();
    $second = PackageAnomalies::openManual($this->package, 'damaged');
    PackageAnomalies::note($second);

    expect(($this->effect)($second))->toMatchArray(['outcome' => 'final'])
        ->and(($this->effect)($second)['articles'][0])->toMatchArray(['effect' => 'final', 'cause' => 'settled', 'stockItemId' => $link->item->id]);

    $b2 = ($this->s->package)('B-2');
    $consumed = PackageAnomalies::linkToStock($b2, '1', '5');
    PackageAnomalies::consume($consumed, $this->s->org->id, '1');
    $third = PackageAnomalies::openManual($b2);
    PackageAnomalies::note($third);
    expect(($this->effect)($third)['articles'][0])->toMatchArray(['effect' => 'final', 'cause' => 'consumed']);
});

it('sans article, décision finale sans ligne ; hors enquête, rien à annoncer', function (): void {
    $anomaly = PackageAnomalies::investigated($this, $this->s);
    expect(($this->effect)($anomaly->id))->toBe(['outcome' => 'final', 'refusal' => null, 'articles' => []]);

    $open = PackageAnomalies::openManual(($this->s->package)('B-2'));
    expect(($this->effect)($open))->toBeNull();
});

it('l’annonce se vérifie : `request` dépose bien une demande, `final` n’en dépose aucune', function (): void {
    PackageAnomalies::linkToStock($this->package, '2', '10');
    $tracked = PackageAnomalies::investigated($this, $this->s);
    expect(($this->effect)($tracked->id)['outcome'])->toBe('request');
    PackageAnomalies::regularize($tracked->id)->assertOk()->assertJsonPath('data.status.code', 'regularization_pending');

    $bare = PackageAnomalies::openManual(($this->s->package)('B-2'));
    PackageAnomalies::note($bare);
    expect(($this->effect)($bare)['outcome'])->toBe('final');
    PackageAnomalies::regularize($bare)->assertOk()->assertJsonPath('data.status.code', 'regularized');
});
