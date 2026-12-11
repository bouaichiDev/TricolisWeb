<?php

use App\Modules\Audit\Models\AuditLog;
use App\Modules\PackageAnomalies\Models\PackageAnomaly;
use App\Modules\PackageAnomalies\Models\PackageAnomalyAdjustment;
use App\Modules\Stock\Enums\StockAdjustmentRequestStatus;
use App\Modules\Stock\Models\StockAdjustmentRequest;
use App\Modules\Stock\Models\StockMovement;
use Tests\Support\PackageAnomalies;
use Tests\Support\StockAdjustments;

/**
 * Régulariser, c'est décider. Avec un lien au stock, la décision dépose une demande
 * de correction, approuvée comme les autres : aucun mouvement avant l'approbation,
 * l'anomalie n'est finale qu'à ce moment. Sans lien, il n'y a aucun stock à corriger :
 * la décision motivée et auditée est la fin de l'histoire.
 */
beforeEach(function (): void {
    $this->seed();
    $this->s = PackageAnomalies::scenario($this);
    $this->package = ($this->s->package)('B-1');
    $this->regularize = fn (PackageAnomaly $anomaly, array $payload = ['reason' => 'Perdu : décision du responsable']) => PackageAnomalies::admin()->postJson("/api/v1/package-anomalies/{$anomaly->id}/regularize", $payload);
});

it('sans lien au stock : décision finale, motivée et auditée, sans aucun mouvement ni demande', function (): void {
    $anomaly = PackageAnomalies::investigated($this, $this->s);
    $movements = StockMovement::count();

    ($this->regularize)($anomaly)->assertOk()->assertJsonPath('data.status.code', 'regularized')
        ->assertJsonPath('data.resolution', 'Perdu : décision du responsable')->assertJsonPath('data.resolvedBy.id', authUser()->id)
        ->assertJsonPath('data.regularization.requests', []);

    $audit = AuditLog::where('action', 'package_anomaly.regularized')->sole();

    expect(StockMovement::count())->toBe($movements)->and(StockAdjustmentRequest::count())->toBe(0)
        ->and($audit->old_values)->toBe(['status' => 'investigating'])
        ->and($audit->new_values)->toMatchArray(['status' => 'regularized', 'stockEffect' => 'none', 'reason' => 'Perdu : décision du responsable']);
});

it('avec lien au stock : dépose une demande en attente, sans toucher au solde ni créer de mouvement', function (): void {
    $link = PackageAnomalies::linkToStock($this->package, '2', '10');
    $anomaly = PackageAnomalies::investigated($this, $this->s);
    $movements = StockMovement::count();

    ($this->regularize)($anomaly)->assertOk()->assertJsonPath('data.status.code', 'regularization_pending')
        ->assertJsonPath('data.resolvedAt', null)->assertJsonPath('data.regularization.requests.0.status', 'pending');

    $request = StockAdjustmentRequest::sole();

    expect($request->status)->toBe(StockAdjustmentRequestStatus::PENDING)->and($request->stock_item_id)->toBe($link->item->id)
        ->and($request->stock_location_id)->toBe($link->location->id)
        ->and((string) $request->displayed_quantity)->toBe('10.000')->and((string) $request->requested_quantity)->toBe('8.000')
        ->and($request->reason.$request->comment)->not->toContain('B-1')->and($request->requested_by)->toBe(authUser()->id)
        ->and($request->reason.$request->comment)->not->toContain('décision du responsable')
        ->and(StockMovement::count())->toBe($movements)->and(StockAdjustments::balance($link->item, $link->location))->toBe('10.000')
        ->and(PackageAnomalyAdjustment::sole()->stock_adjustment_request_id)->toBe($request->id);
});

it('l’approbation crée le mouvement et rend l’anomalie finale ; une note n’y change plus rien', function (): void {
    $link = PackageAnomalies::linkToStock($this->package, '2', '10');
    $anomaly = PackageAnomalies::investigated($this, $this->s);
    ($this->regularize)($anomaly)->assertOk();
    $request = StockAdjustmentRequest::sole();

    StockAdjustments::approve($request, ['reviewComment' => 'Validé'])->assertOk();

    $final = $anomaly->fresh();
    $movement = StockMovement::where('source_entity_id', $request->id)->sole();

    expect($final->status)->toBe('regularized')->and($final->resolved_at)->not->toBeNull()->and($final->resolved_by)->toBe(authUser()->id)
        ->and($final->resolution)->toBe('Perdu : décision du responsable')
        ->and($movement->source_entity_type)->toBe('stock_adjustment_request')->and((string) $movement->quantity)->toBe('2.000')
        ->and(StockAdjustments::balance($link->item, $link->location))->toBe('8.000')
        ->and(AuditLog::where('action', 'package_anomaly.regularized')->sole()->new_values)
        ->toMatchArray(['status' => 'regularized', 'stockEffect' => 'movements', 'stockAdjustmentRequestId' => $request->id, 'stockMovementId' => $movement->id]);
    PackageAnomalies::admin()->postJson("/api/v1/package-anomalies/{$anomaly->id}/notes", ['note' => 'Après coup'])->assertStatus(409);
});

it('le refus ramène en enquête, avec le commentaire en note, et une nouvelle décision reste possible', function (): void {
    $link = PackageAnomalies::linkToStock($this->package, '2', '10');
    $anomaly = PackageAnomalies::investigated($this, $this->s);
    ($this->regularize)($anomaly)->assertOk();

    StockAdjustments::reject(StockAdjustmentRequest::sole(), ['reviewComment' => 'Colis à rechercher encore'])->assertOk();

    $back = $anomaly->fresh();

    expect($back->status)->toBe('investigating')->and($back->resolved_at)->toBeNull()->and($back->resolution)->toBeNull()
        ->and($back->notes()->orderByDesc('id')->first()->note)->toContain('Colis à rechercher encore')
        ->and(StockAdjustments::balance($link->item, $link->location))->toBe('10.000')
        ->and(AuditLog::where('action', 'package_anomaly.regularization_rejected')->sole()->new_values)->toMatchArray(['status' => 'investigating']);

    ($this->regularize)($anomaly->fresh())->assertOk()->assertJsonPath('data.status.code', 'regularization_pending');
    expect(StockAdjustmentRequest::count())->toBe(2);
});

it('refuse de régulariser sans enquête, sans motif, ou deux fois', function (): void {
    PackageAnomalies::linkToStock($this->package, '2', '10');
    PackageAnomalies::closeWithMissing($this, $this->s);
    $anomaly = PackageAnomaly::sole();

    ($this->regularize)($anomaly)->assertStatus(409);
    PackageAnomalies::admin()->postJson("/api/v1/package-anomalies/{$anomaly->id}/notes", ['note' => 'Recherches'])->assertCreated();
    ($this->regularize)($anomaly, ['reason' => ' '])->assertUnprocessable()->assertJsonValidationErrors('reason');
    ($this->regularize)($anomaly)->assertOk();
    ($this->regularize)($anomaly)->assertStatus(409);

    expect(StockAdjustmentRequest::count())->toBe(1);
});

it('répond 409 sans rien écrire quand une demande attend déjà pour cet article', function (): void {
    $link = PackageAnomalies::linkToStock($this->package, '2', '10');
    $anomaly = PackageAnomalies::investigated($this, $this->s);
    PackageAnomalies::unrelatedRequest($link, $this->s->org->id);

    ($this->regularize)($anomaly)->assertStatus(409);

    expect($anomaly->fresh()->status)->toBe('investigating')->and(PackageAnomalyAdjustment::count())->toBe(0);
});

it('un colis confirmé par le dépôt pendant l’attente ne décide rien ; le responsable qui le dit retrouvé annule la demande : aucun mouvement', function (): void {
    $link = PackageAnomalies::linkToStock($this->package, '2', '10');
    $anomaly = PackageAnomalies::investigated($this, $this->s);
    ($this->regularize)($anomaly)->assertOk();

    PackageAnomalies::operation($this, $this->s, 'depot', 'depot.return.confirm', ['packageBarcode' => 'B-1', 'condition' => 'ok']);

    expect($anomaly->fresh()->status)->not->toBe('found')->and(StockAdjustmentRequest::sole()->status)->toBe(StockAdjustmentRequestStatus::PENDING);
    PackageAnomalies::admin()->postJson("/api/v1/package-anomalies/{$anomaly->id}/found", ['reason' => 'Revenu au dépôt'])->assertOk();
    $request = StockAdjustmentRequest::sole();

    expect($anomaly->fresh()->status)->toBe('found')->and($request->status)->toBe(StockAdjustmentRequestStatus::REJECTED)
        ->and($request->review_comment)->toContain('annulée')->and(StockAdjustments::balance($link->item, $link->location))->toBe('10.000');
    StockAdjustments::approve($request)->assertStatus(409);
});

it('ne fait rien pour une demande de correction sans rapport avec une anomalie', function (): void {
    $link = PackageAnomalies::linkToStock($this->package, '2', '10');
    $anomaly = PackageAnomalies::investigated($this, $this->s);

    StockAdjustments::approve(PackageAnomalies::unrelatedRequest($link, $this->s->org->id))->assertOk();

    expect($anomaly->fresh()->status)->toBe('investigating')->and(StockAdjustments::balance($link->item, $link->location))->toBe('9.000');
});
