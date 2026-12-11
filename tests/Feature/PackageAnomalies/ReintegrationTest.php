<?php

use App\Http\Resources\Api\V1\Customer\Stock\CustomerStockMovementResource;
use App\Modules\Audit\Models\AuditLog;
use App\Modules\Mobile\Sync\ReturnCodes;
use App\Modules\Orders\Models\OrderServicePackage;
use App\Modules\Organizations\Models\Organization;
use App\Modules\PackageAnomalies\Exceptions\PackageAnomalyConflict;
use App\Modules\PackageAnomalies\Models\PackageAnomaly;
use App\Modules\PackageAnomalies\Models\PackageAnomalyAdjustment;
use App\Modules\PackageAnomalies\Models\PackageAnomalyReintegration;
use App\Modules\PackageAnomalies\Services\RegularizationGuards;
use App\Modules\PackageAnomalies\Services\RegularizationLedger;
use App\Modules\Stock\Models\StockAdjustmentRequest;
use App\Modules\Stock\Models\StockBalance;
use App\Modules\Stock\Models\StockLocation;
use App\Modules\Stock\Models\StockMovement;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\Request;
use Tests\Support\PackageAnomalies;
use Tests\Support\StockAdjustments;

/**
 * Colis retrouvé après une correction approuvée : le responsable le réintègre d'un geste explicite. Un mouvement d'entrée, de ce
 * que la correction a réellement retiré, audité ; jamais deux fois, à la base près. Le colis perdu de nouveau se régularise de nouveau.
 */
beforeEach(function (): void {
    $this->seed();
    $this->s = PackageAnomalies::scenario($this);
    $this->package = ($this->s->package)('B-1');
    $this->link = PackageAnomalies::linkToStock($this->package, '2', '10');
    $this->balance = fn (?StockLocation $at = null): string => (string) StockBalance::where('stock_item_id', $this->link->item->id)->where('stock_location_id', ($at ?? $this->link->location)->id)->value('quantity');
    $this->path = fn (string $id): string => "/api/v1/package-anomalies/{$id}/reintegrate";
    $this->reintegrate = fn (string $id, array $body = []) => PackageAnomalies::admin()->postJson(($this->path)($id), ['reason' => 'Retrouvé derrière le quai', 'stockLocationId' => $this->link->location->id, ...$body]);
    // Introuvable → enquête → régularisé (2 sortis, solde 8) → réapparu, confirmé retrouvé.
    $this->lostThenFound = function (): PackageAnomaly {
        $anomaly = PackageAnomaly::where('package_id', $this->package->id)->where('anomaly_type', 'missing')->whereIn('status', ['open', 'investigating'])->first()
            ?? PackageAnomaly::findOrFail(PackageAnomalies::openManual($this->package));
        PackageAnomalies::note($anomaly->id);
        PackageAnomalies::regularize($anomaly->id)->assertOk();
        StockAdjustments::approve(StockAdjustmentRequest::where('status', 'pending')->latest('id')->firstOrFail())->assertOk();
        expect($anomaly->fresh()->status)->toBe('regularized');
        $id = PackageAnomalies::openManual($this->package, 'reappeared', 'Revu au quai');
        PackageAnomalies::admin()->postJson("/api/v1/package-anomalies/{$id}/found", ['reason' => 'Confirmé', 'stockLocationId' => $this->link->location->id])->assertOk();

        return PackageAnomaly::findOrFail($id);
    };
    $this->found = ($this->lostThenFound)();
});

it('crée un mouvement d’entrée explicite, de ce qui avait été retiré, et l’audite avec anciennes et nouvelles valeurs', function (): void {
    $id = $this->found->id;
    expect(($this->balance)())->toBe('8.000');

    $detail = ($this->reintegrate)($id)->assertOk()->json('data');

    $row = PackageAnomalyReintegration::sole();
    $movement = StockMovement::where('source_entity_type', 'stock_reintegration')->sole();
    $audit = AuditLog::where('action', 'package_anomaly.reintegrated')->sole();

    expect(($this->balance)())->toBe('10.000')
        ->and((string) $movement->quantity)->toBe('2.000')->and($movement->source_location_id)->toBeNull()->and($movement->destination_location_id)->toBe($this->link->location->id)
        ->and($movement->source_entity_id)->toBe($row->id)->and($movement->movement_type)->toBe('adjustment')
        ->and($row->stock_movement_id)->toBe($movement->id)->and($row->reason)->toBe('Retrouvé derrière le quai')
        ->and($audit->old_values['balances'])->toBe([$this->link->item->id => '8.000'])
        ->and($audit->new_values['balances'])->toBe([$this->link->item->id => '10.000'])
        ->and($audit->new_values['reason'])->toBe('Retrouvé derrière le quai')
        ->and($audit->new_values['articles'][0]['stockMovementId'])->toBe($movement->id)
        ->and($audit->user_id)->not->toBeNull()
        ->and($detail['reintegration']['state'])->toBe('done')
        ->and($detail['reintegration']['done'][0]['quantity'])->toBe('2.000')
        ->and($detail['approvedRegularization'])->toBe([])
        ->and($detail['availableActions'])->not->toContain('reintegrate');
});

it('dit l’état avant le geste, et ne propose que ce qui est possible', function (): void {
    $detail = PackageAnomalies::admin()->getJson("/api/v1/package-anomalies/{$this->found->id}")->assertOk()->json('data');

    expect($detail['reintegration']['state'])->toBe('available')
        ->and($detail['reintegration']['articles'][0]['quantity'])->toBe('2.000')
        ->and($detail['availableActions'])->toContain('reintegrate');

    $regularized = PackageAnomaly::where('package_id', $this->package->id)->where('status', 'regularized')->sole();
    expect(PackageAnomalies::admin()->getJson("/api/v1/package-anomalies/{$regularized->id}")->assertOk()->json('data.reintegration.state'))->toBe('waiting');
});

it('exige un motif et un emplacement du dépôt', function (): void {
    ($this->reintegrate)($this->found->id, ['reason' => ''])->assertUnprocessable()->assertJsonValidationErrors('reason');
    ($this->reintegrate)($this->found->id, ['stockLocationId' => null])->assertUnprocessable()->assertJsonValidationErrors('stockLocationId');
    $elsewhere = StockLocation::factory()->create();
    ($this->reintegrate)($this->found->id, ['stockLocationId' => $elsewhere->id])->assertUnprocessable()->assertJsonValidationErrors('stockLocationId');

    expect(StockMovement::where('source_entity_type', 'stock_reintegration')->exists())->toBeFalse();
});

it('refuse de réintégrer deux fois : 409, et rien de plus au stock', function (): void {
    ($this->reintegrate)($this->found->id)->assertOk();
    ($this->reintegrate)($this->found->id)->assertConflict();

    expect(($this->balance)())->toBe('10.000')->and(PackageAnomalyReintegration::count())->toBe(1);
});

it('s’y oppose aussi en base, sans passer par le code', function (): void {
    ($this->reintegrate)($this->found->id)->assertOk();
    $row = PackageAnomalyReintegration::sole();

    expect(fn () => PackageAnomalyReintegration::create([...$row->only(['organization_id', 'package_anomaly_id', 'package_id', 'stock_adjustment_request_id', 'stock_item_id', 'stock_location_id', 'reason']), 'quantity' => '2', 'created_at' => now()]))
        ->toThrow(UniqueConstraintViolationException::class);
});

it('refuse une double régularisation en base : une même quantité cumulée ne se couvre qu’une fois, un complément si', function (): void {
    $request = StockAdjustmentRequest::where('status', 'approved')->sole();
    $adjustment = PackageAnomalyAdjustment::where('stock_adjustment_request_id', $request->id)->sole();
    $guards = app(RegularizationGuards::class);
    $same = bcadd((string) $adjustment->quantity, '0', 3);

    expect(fn () => $guards->claim($this->package->id, $adjustment->order_line_id, $request->id, $same))->toThrow(PackageAnomalyConflict::class);
    $guards->claim($this->package->id, $adjustment->order_line_id, $request->id, bcadd($same, '1', 3));
});

it('n’accepte le geste que d’une anomalie retrouvée, d’un colis libre, et pas livré', function (): void {
    $regularized = PackageAnomaly::where('package_id', $this->package->id)->where('status', 'regularized')->sole();
    ($this->reintegrate)($regularized->id)->assertConflict();

    $open = PackageAnomalies::openManual($this->package);
    ($this->reintegrate)($this->found->id)->assertConflict()->assertJsonPath('message', 'Ce colis est encore retenu : confirmez-le retrouvé avant de le réintégrer.');
    ($this->reintegrate)($open)->assertConflict();

    expect(($this->balance)())->toBe('8.000');
});

it('refuse un colis livré : il n’est pas au dépôt, l’écran le dit', function (): void {
    OrderServicePackage::where('package_id', $this->package->id)->update(['status' => ReturnCodes::all()['delivered']]);

    expect(PackageAnomalies::admin()->getJson("/api/v1/package-anomalies/{$this->found->id}")->json('data.reintegration.state'))->toBe('delivered');
    ($this->reintegrate)($this->found->id)->assertConflict();

    expect(($this->balance)())->toBe('8.000');
});

it('refuse si rien n’a été retiré : le colis retrouvé sans correction approuvée', function (): void {
    ($this->reintegrate)($this->found->id)->assertOk();
    $again = PackageAnomalies::openManual($this->package);
    PackageAnomalies::admin()->postJson("/api/v1/package-anomalies/{$again}/found", ['reason' => 'Revu'])->assertOk();

    ($this->reintegrate)($again)->assertConflict()->assertJsonPath('message', 'Aucune correction approuvée à réintégrer pour ce colis.');
});

it('refuse une version périmée', function (): void {
    ($this->reintegrate)($this->found->id, ['version' => $this->found->version + 5])->assertConflict();

    expect(PackageAnomalyReintegration::count())->toBe(0);
});

it('reperdu ensuite, le colis se régularise de nouveau et se réintègre encore, sans compte double', function (): void {
    ($this->reintegrate)($this->found->id)->assertOk();
    expect(app(RegularizationLedger::class)->approvedByLine($this->package->id))->toBe([]);

    $second = ($this->lostThenFound)();
    expect(($this->balance)())->toBe('8.000')->and(StockAdjustmentRequest::where('status', 'approved')->count())->toBe(2);

    ($this->reintegrate)($second->id)->assertOk();
    expect(($this->balance)())->toBe('10.000')->and(PackageAnomalyReintegration::count())->toBe(2);
});

it('garde la confirmation de commande exacte : une ligne réintégrée n’est plus déduite', function (): void {
    $line = array_key_first(app(RegularizationLedger::class)->approvedByLine($this->package->id));
    expect(app(RegularizationLedger::class)->quantities([$line]))->toBe([$line => '2.000']);

    ($this->reintegrate)($this->found->id)->assertOk();

    expect(app(RegularizationLedger::class)->quantities([$line]))->toBe([]);
});

it('réserve le geste à sa permission, et à son organisation', function (): void {
    $id = $this->found->id;
    $body = ['reason' => 'x', 'stockLocationId' => $this->link->location->id];

    PackageAnomalies::memberWith(['packages.view_anomalies', 'packages.manage_anomalies', 'packages.regularize_anomalies'])->postJson(($this->path)($id), $body)->assertForbidden();
    PackageAnomalies::memberWith(['packages.reintegrate_anomalies'], 'reintegrateur')->postJson(($this->path)($id), $body)->assertOk();

    $this->found->forceFill(['organization_id' => Organization::factory()->create()->id])->save();
    PackageAnomalies::admin()->postJson(($this->path)($id), $body)->assertNotFound();
});

it('reste neutre au portail : le mouvement n’a ni origine interne ni colis', function (): void {
    ($this->reintegrate)($this->found->id)->assertOk();
    $movement = StockMovement::where('source_entity_type', 'stock_reintegration')->sole();

    $view = (new CustomerStockMovementResource($movement))->toArray(new Request);

    expect($view['sourceEntityType'])->toBeNull()->and($view['sourceEntityId'])->toBeNull()->and($view['direction'])->toBe('entry')
        ->and(json_encode($view, JSON_THROW_ON_ERROR))->not->toContain('B-1')->not->toContain($this->found->id);
});

it('deux cycles dans la même seconde : la seconde régularisation n’est pas prise pour déjà compensée', function (): void {
    // Horloge figée : sans ordre entre les deux cycles autre que l'horodatage, le second paraissait déjà réintégré.
    $this->travelTo($this->found->fresh()->opened_at);
    ($this->reintegrate)($this->found->id)->assertOk();

    $second = ($this->lostThenFound)();
    ($this->reintegrate)($second->id)->assertOk();

    expect(($this->balance)())->toBe('10.000')->and(PackageAnomalyReintegration::count())->toBe(2);
});
