<?php

use App\Modules\Audit\Models\AuditLog;
use App\Modules\PackageAnomalies\Models\PackageAnomaly;
use App\Modules\PackageAnomalies\Support\AnomalyCodes;
use App\Modules\Stock\Models\StockAdjustmentRequest;
use Tests\Support\PackageAnomalies;
use Tests\Support\StockAdjustments;

/**
 * Un agent de dépôt n'a pas le droit de clore une enquête : il dit un fait, le colis est revenu. La ligne se confirme, l'anomalie
 * reçoit une note, l'écran la montre « retrouvé, à décider », et le responsable décide. Une correction en attente reste en attente.
 */
beforeEach(function (): void {
    $this->seed();
    $this->s = PackageAnomalies::scenario($this);
    $this->confirm = fn (): array => PackageAnomalies::operation($this, $this->s, 'depot', 'depot.return.confirm', ['packageBarcode' => 'B-1', 'condition' => 'ok'])[0];
    $this->row = fn (PackageAnomaly $anomaly): array => collect(PackageAnomalies::admin()->getJson('/api/v1/package-anomalies')->assertOk()->json('data'))->firstWhere('id', $anomaly->id);
    $this->detail = fn (PackageAnomaly $anomaly): array => PackageAnomalies::admin()->getJson("/api/v1/package-anomalies/{$anomaly->id}")->assertOk()->json('data');
});

it('en enquête : garde le fait physique, ne résout rien, et le dit à l’écran', function (): void {
    $anomaly = PackageAnomalies::investigated($this, $this->s);
    $version = $anomaly->fresh()->version;
    expect(($this->row)($anomaly)['foundAtDepot'])->toBeFalse();

    $confirmed = ($this->confirm)();

    $fresh = $anomaly->fresh();
    expect($confirmed['result'])->toBe('accepted')->and(($this->s->line)('B-1')->status)->toBe('returned')
        ->and($fresh->status)->toBe('investigating')->and($fresh->resolved_at)->toBeNull()->and($fresh->version)->toBe($version + 1)
        ->and($fresh->notes()->orderByDesc('created_at')->orderByDesc('id')->first()->note)->toContain('T-MOI')->toContain('à décider')
        ->and(AuditLog::where('action', 'package_anomaly.found')->count())->toBe(0)
        ->and(PackageAnomaly::where('package_id', $anomaly->package_id)->count())->toBe(1)
        ->and(($this->row)($anomaly)['foundAtDepot'])->toBeTrue()
        ->and(($this->detail)($anomaly)['foundAtDepot'])->toBeTrue()
        ->and(($this->detail)($anomaly)['availableActions'])->toContain('found');
});

it('en attente d’approbation : la correction reste en attente, le valideur et le responsable décident', function (): void {
    $link = PackageAnomalies::linkToStock(($this->s->package)('B-1'), '2', '10');
    $anomaly = PackageAnomalies::investigated($this, $this->s);
    PackageAnomalies::regularize($anomaly->id)->assertOk()->assertJsonPath('data.status.code', AnomalyCodes::awaitingApproval());

    $confirmed = ($this->confirm)();

    expect($confirmed['result'])->toBe('accepted')->and(($this->s->line)('B-1')->status)->toBe('returned')
        ->and($anomaly->fresh()->status)->toBe(AnomalyCodes::awaitingApproval())
        ->and(StockAdjustmentRequest::sole()->status->value)->toBe('pending')
        ->and(($this->row)($anomaly)['foundAtDepot'])->toBeTrue()
        ->and(StockAdjustments::balance($link->item, $link->location))->toBe('10.000');

    // Le responsable tranche : retrouvé, sa correction en attente tombe, comme au back-office.
    PackageAnomalies::admin()->postJson("/api/v1/package-anomalies/{$anomaly->id}/found", ['reason' => 'Revenu au dépôt'])->assertOk()->assertJsonPath('data.status.code', 'found');

    expect(StockAdjustmentRequest::sole()->status->value)->toBe('rejected')->and(($this->row)($anomaly)['foundAtDepot'])->toBeFalse();
});

it('garde le colis hors du stock tant que le responsable n’a pas décidé', function (): void {
    $anomaly = PackageAnomalies::investigated($this, $this->s);
    ($this->confirm)();

    [$prepared] = PackageAnomalies::operation($this, $this->s, 'depot', 'tour.package.prepare', ['packageBarcode' => 'B-1', 'status' => 'prepared', 'expectedStatus' => 'returned']);

    expect($prepared['result'])->toBe('conflict')->and($anomaly->fresh()->status)->toBe('investigating');
});

it('ouverte, sans enquête : le dépôt la résout encore', function (): void {
    PackageAnomalies::closeWithMissing($this, $this->s);
    $anomaly = PackageAnomaly::sole();

    ($this->confirm)();

    expect($anomaly->fresh()->status)->toBe('found')->and(($this->row)($anomaly)['foundAtDepot'])->toBeFalse();
});
