<?php

use App\Modules\Audit\Models\AuditLog;
use App\Modules\PackageAnomalies\Listeners\SettleRegularization;
use App\Modules\PackageAnomalies\Models\PackageAnomaly;
use App\Modules\Stock\Actions\ApproveStockAdjustmentRequestAction;
use App\Modules\Stock\Actions\RejectStockAdjustmentRequestAction;
use App\Modules\Stock\Events\StockAdjustmentRequestReviewed;
use App\Modules\Stock\Models\StockAdjustmentRequest;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Tests\Support\PackageAnomalies;
use Tests\Support\StockAdjustments;

/**
 * L'anomalie se règle **après** le commit de la décision, dans sa propre transaction, sous verrou
 * et sur une lecture fraîche : le dernier à valider voit forcément les autres. Une vraie concurrence
 * (deux connexions) n'est pas jouée ici : on prouve l'ordre et la logique, de façon déterministe.
 */
beforeEach(function (): void {
    $this->seed();
    $this->s = PackageAnomalies::scenario($this);
    $this->package = ($this->s->package)('B-1');
    $this->first = PackageAnomalies::linkToStock($this->package, '2', '10');
    $this->second = PackageAnomalies::linkToStock($this->package, '1', '5');
    $this->anomaly = PackageAnomalies::investigated($this, $this->s);
    PackageAnomalies::regularize($this->anomaly->id)->assertOk();
    $byItem = StockAdjustmentRequest::all()->keyBy('stock_item_id');
    $this->r1 = $byItem[$this->first->item->id];
    $this->r2 = $byItem[$this->second->item->id];
    $this->context = fn (): AuditContext => new AuditContext($this->s->org->id, authUser());
    $this->approve = fn (StockAdjustmentRequest $request) => app(ApproveStockAdjustmentRequestAction::class)->execute($request, null, null, ($this->context)(), now()->toDateTimeString());
    $this->show = fn () => PackageAnomalies::admin()->getJson("/api/v1/package-anomalies/{$this->anomaly->id}")->assertOk();
});

it('règle l’anomalie après le commit de la décision, pas pendant', function (): void {
    ($this->approve)($this->r1);

    DB::transaction(function (): void {
        ($this->approve)($this->r2);
        expect($this->anomaly->fresh()->status)->toBe('regularization_pending');
    });

    expect($this->anomaly->fresh()->status)->toBe('regularized')
        ->and(AuditLog::where('action', 'package_anomaly.regularized')->count())->toBe(1);
});

it('une décision annulée ne règle rien : ni demande, ni solde, ni anomalie', function (): void {
    $audits = AuditLog::count();

    expect(fn () => DB::transaction(function (): void {
        ($this->approve)($this->r1);
        ($this->approve)($this->r2);
        throw new RuntimeException('Panne après la décision');
    }))->toThrow(RuntimeException::class);

    expect($this->anomaly->fresh()->status)->toBe('regularization_pending')
        ->and($this->r1->fresh()->isPending())->toBeTrue()->and($this->r2->fresh()->isPending())->toBeTrue()
        ->and(StockAdjustments::balance($this->first->item, $this->first->location))->toBe('10.000')
        ->and(AuditLog::count())->toBe($audits);
});

it('deux demandes approuvées, les deux écouteurs passés : une seule résolution', function (): void {
    Event::fake([StockAdjustmentRequestReviewed::class]);
    ($this->approve)($this->r1);
    ($this->approve)($this->r2);
    expect($this->anomaly->fresh()->status)->toBe('regularization_pending');
    Event::assertDispatchedTimes(StockAdjustmentRequestReviewed::class, 2);

    $listener = app(SettleRegularization::class);
    $listener->handle(new StockAdjustmentRequestReviewed($this->r1->fresh(), ($this->context)()));
    $listener->handle(new StockAdjustmentRequestReviewed($this->r2->fresh(), ($this->context)()));

    expect($this->anomaly->fresh()->status)->toBe('regularized')
        ->and(AuditLog::where('action', 'package_anomaly.regularized')->count())->toBe(1);
});

it('se répare à la lecture du détail : plus aucune demande n’attend, l’anomalie ne reste pas bloquée', function (): void {
    Event::fake([StockAdjustmentRequestReviewed::class]);
    ($this->approve)($this->r1);
    ($this->approve)($this->r2);

    ($this->show)()->assertJsonPath('data.status.code', 'regularized')->assertJsonPath('data.resolvedBy.id', authUser()->id);

    expect(AuditLog::where('action', 'package_anomaly.regularized')->sole()->new_values)->toMatchArray(['stockEffect' => 'movements']);
});

it('la lecture répare aussi un refus resté sans suite : retour en enquête', function (): void {
    Event::fake([StockAdjustmentRequestReviewed::class]);
    ($this->approve)($this->r1);
    app(RejectStockAdjustmentRequestAction::class)->execute($this->r2, 'Recompté', ($this->context)(), now()->toDateTimeString());

    ($this->show)()->assertJsonPath('data.status.code', 'investigating');

    expect($this->anomaly->fresh()->notes()->orderByDesc('id')->first()->note)->toContain('Recompté');
});

it('ne touche pas à l’attente tant qu’une demande sœur reste à trancher', function (): void {
    ($this->approve)($this->r1);

    ($this->show)()->assertJsonPath('data.status.code', 'regularization_pending');
});

it('un règlement en échec ne casse pas la décision validée ; la lecture suivante le rattrape', function (): void {
    $broken = true;
    Event::listen('eloquent.saving: '.PackageAnomaly::class, function () use (&$broken): void {
        throw_if($broken, new RuntimeException('Panne du règlement'));
    });

    StockAdjustments::approve($this->r1)->assertOk();
    StockAdjustments::approve($this->r2)->assertOk();
    expect($this->r2->fresh()->isPending())->toBeFalse()->and($this->anomaly->fresh()->status)->toBe('regularization_pending');

    $broken = false;
    ($this->show)()->assertJsonPath('data.status.code', 'regularized');
});
