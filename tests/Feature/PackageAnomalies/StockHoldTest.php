<?php

use App\Modules\Mobile\Sync\DepotStock;
use App\Modules\PackageAnomalies\Models\PackageAnomaly;
use App\Modules\Stock\Models\StockAdjustmentRequest;
use App\Modules\Stock\Models\StockLocation;
use Illuminate\Support\Carbon;
use Tests\Support\DriverLoading;
use Tests\Support\PackageAnomalies;
use Tests\Support\StockAdjustments;

/**
 * Le stock opérationnel du dépôt reste cohérent avec l'anomalie : introuvable, hors de
 * la vue ; retrouvé, de retour ; régularisé, hors de la vue pour de bon, même si le
 * colis réapparaît — le dépôt confirme, une anomalie « réapparu » attend le responsable.
 * Ce qui le retient refuse de le préparer (`prepared`), rien d'autre ; un colis endommagé,
 * seulement si la configuration le demande.
 */
beforeEach(function (): void {
    $this->seed();
    Carbon::setTestNow(now());
    $this->s = PackageAnomalies::scenario($this);
    $this->location = StockLocation::factory()->forDepot($this->s->tour->depot)->create(['location_code' => 'R-01']);
    $this->b2 = ($this->s->package)('B-2');
    $this->b2->update(['current_stock_location_id' => $this->location->id]);
    $this->served = fn (): array => app(DepotStock::class)->atDepot($this->s->org->id, $this->s->tour->depot_id)->pluck('barcode')->all();
    $this->open = fn (string $type = 'missing') => PackageAnomalies::admin()->postJson('/api/v1/package-anomalies', ['packageId' => $this->b2->id, 'type' => $type, 'reason' => 'Inventaire'])->assertCreated()->json('data.id');
});

it('sort du stock opérationnel un colis introuvable ouvert à la main, le rend une fois retrouvé', function (): void {
    expect(($this->served)())->toContain('B-2');

    $id = ($this->open)();
    expect(($this->served)())->not->toContain('B-2');

    PackageAnomalies::admin()->postJson("/api/v1/package-anomalies/{$id}/found", ['reason' => 'Retrouvé en rayon'])->assertOk();
    expect(($this->served)())->toContain('B-2');
});

it('dit la sortie et le retour dans le flux de changements du dépôt', function (): void {
    $changes = fn () => app(DepotStock::class)->changes($this->s->org->id, $this->s->tour->depot_id, now()->subSecond()->toImmutable());

    Carbon::setTestNow(now()->addMinutes(5));
    $id = ($this->open)();
    expect(collect($changes()['tombstones'])->pluck('id'))->toContain($this->b2->id);

    Carbon::setTestNow(now()->addMinutes(5));
    PackageAnomalies::admin()->postJson("/api/v1/package-anomalies/{$id}/found", ['reason' => 'Retrouvé'])->assertOk();
    expect(collect($changes()['packages'])->pluck('barcode'))->toContain('B-2');
});

it('refuse de préparer un colis introuvable tant qu’il n’est pas retrouvé ; signaler reste possible', function (): void {
    $id = ($this->open)();

    $prepare = fn () => PackageAnomalies::operation($this, $this->s, 'depot', 'tour.package.prepare', ['packageBarcode' => 'B-2', 'status' => 'prepared', 'expectedStatus' => 'pending'])[0];

    $refused = $prepare();
    expect($refused['result'])->toBe('conflict')->and($refused['message'])->toContain('anomalie')->and(($this->s->line)('B-2')->status)->toBe('pending');

    // Signaler reste possible : « manquant » ou « endommagé » ne remettent rien en circulation.
    [$signalled] = PackageAnomalies::operation($this, $this->s, 'depot', 'tour.package.prepare', ['packageBarcode' => 'B-2', 'status' => 'damaged', 'comment' => 'Vu au quai', 'expectedStatus' => 'pending']);
    expect($signalled['result'])->toBe('accepted');
    ($this->s->line)('B-2')->forceFill(['status' => 'pending'])->save();

    PackageAnomalies::admin()->postJson("/api/v1/package-anomalies/{$id}/found", ['reason' => 'Contrôlé : conforme'])->assertOk();
    expect($prepare()['result'])->toBe('accepted');
});

it('laisse un colis endommagé au dépôt, et préparable : le dépôt n’est pas bloqué, le responsable le voit', function (): void {
    ($this->open)('damaged');
    expect(($this->served)())->toContain('B-2');

    [$prepared] = PackageAnomalies::operation($this, $this->s, 'depot', 'tour.package.prepare', ['packageBarcode' => 'B-2', 'status' => 'prepared', 'expectedStatus' => 'pending']);

    expect($prepared['result'])->toBe('accepted')->and(PackageAnomaly::sole()->status)->toBe('open');
});

it('retient aussi un colis endommagé si la configuration le demande', function (): void {
    config(['package_anomalies.blocks_circulation_types' => ['missing', 'damaged', 'reappeared']]);
    ($this->open)('damaged');

    [$refused] = PackageAnomalies::operation($this, $this->s, 'depot', 'tour.package.prepare', ['packageBarcode' => 'B-2', 'status' => 'prepared', 'expectedStatus' => 'pending']);

    expect($refused['result'])->toBe('conflict')->and(($this->served)())->toContain('B-2');
});

it('refuse de charger un colis passé en anomalie après sa préparation', function (): void {
    ($this->open)();
    ($this->s->line)('B-2')->forceFill(['status' => 'prepared'])->save();

    // Scanné après l'ouverture de l'anomalie : un chargement antérieur, lui, est un fait (`FieldFactsTest`).
    [$refused] = PackageAnomalies::sync($this, $this->s, 'driver', [[...DriverLoading::operation('tour.package.load', $this->s->tour, ['packageBarcode' => 'B-2']), 'occurredAtDevice' => now()->addMinute()->toIso8601String()]]);

    expect($refused['result'])->toBe('conflict')->and($refused['message'])->toContain('anomalie')->and(($this->s->line)('B-2')->status)->toBe('prepared');
});

it('garde hors du stock un colis régularisé ; s’il réapparaît, le dépôt confirme et le responsable est saisi', function (): void {
    $link = PackageAnomalies::linkToStock(($this->s->package)('B-1'), '2', '10');
    $anomaly = PackageAnomalies::investigated($this, $this->s);
    PackageAnomalies::admin()->postJson("/api/v1/package-anomalies/{$anomaly->id}/regularize", ['reason' => 'Perdu'])->assertOk()->assertJsonPath('data.status.code', 'regularization_pending');
    StockAdjustments::approve(StockAdjustmentRequest::sole())->assertOk();
    expect($anomaly->fresh()->status)->toBe('regularized');
    ($this->s->package)('B-1')->update(['current_stock_location_id' => $this->location->id]);
    expect(($this->served)())->not->toContain('B-1');

    [$confirmed] = PackageAnomalies::operation($this, $this->s, 'depot', 'depot.return.confirm', ['packageBarcode' => 'B-1', 'condition' => 'ok']);

    $reappeared = PackageAnomaly::where('anomaly_type', 'reappeared')->sole();
    expect($confirmed['result'])->toBe('accepted')->and(($this->s->line)('B-1')->status)->toBe('returned')
        ->and($anomaly->fresh()->status)->toBe('regularized')->and($reappeared->status)->toBe('open')
        ->and(($this->served)())->not->toContain('B-1');

    // De retour au stock opérationnel ; le solde, lui, reste corrigé : rien ne le recrédite d'office.
    PackageAnomalies::admin()->postJson("/api/v1/package-anomalies/{$reappeared->id}/found", ['reason' => 'Bien de retour, stock à recréditer'])->assertOk()
        ->assertJsonPath('data.approvedRegularization.0.quantity', '2.000');
    expect(($this->served)())->toContain('B-1')->and(StockAdjustments::balance($link->item, $link->location))->toBe('8.000');
});

it('un colis réapparu qu’on régularise à son tour reste hors du stock, sans sortir une seconde fois', function (): void {
    $link = PackageAnomalies::linkToStock(($this->s->package)('B-1'), '2', '10');
    $anomaly = PackageAnomalies::investigated($this, $this->s);
    PackageAnomalies::admin()->postJson("/api/v1/package-anomalies/{$anomaly->id}/regularize", ['reason' => 'Perdu'])->assertOk();
    StockAdjustments::approve(StockAdjustmentRequest::sole())->assertOk();
    ($this->s->package)('B-1')->update(['current_stock_location_id' => $this->location->id]);
    PackageAnomalies::operation($this, $this->s, 'depot', 'depot.return.confirm', ['packageBarcode' => 'B-1', 'condition' => 'ok']);
    $reappeared = PackageAnomaly::where('anomaly_type', 'reappeared')->sole();

    PackageAnomalies::admin()->postJson("/api/v1/package-anomalies/{$reappeared->id}/notes", ['note' => 'Inutilisable'])->assertCreated();
    PackageAnomalies::admin()->postJson("/api/v1/package-anomalies/{$reappeared->id}/regularize", ['reason' => 'Mis au rebut'])->assertOk()->assertJsonPath('data.status.code', 'regularized');

    expect(($this->served)())->not->toContain('B-1')
        ->and(StockAdjustmentRequest::count())->toBe(1)->and(StockAdjustments::balance($link->item, $link->location))->toBe('8.000');
});

it('une clôture sans anomalie ne change rien aux flux chauffeur et dépôt', function (): void {
    PackageAnomalies::operation($this, $this->s, 'driver', 'tour.package.load', ['packageBarcode' => 'B-1']);
    [$unload] = PackageAnomalies::operation($this, $this->s, 'driver', 'tour.package.unload', ['packageBarcode' => 'B-1', 'condition' => 'ok']);
    [$confirm] = PackageAnomalies::operation($this, $this->s, 'depot', 'depot.return.confirm', ['packageBarcode' => 'B-1', 'condition' => 'ok']);
    PackageAnomalies::operation($this, $this->s, 'driver', 'tour.return.submit');
    [$close] = PackageAnomalies::operation($this, $this->s, 'depot', 'depot.return.close');

    expect([$unload['result'], $confirm['result'], $close['result']])->toBe(['accepted', 'accepted', 'accepted'])
        ->and(PackageAnomaly::count())->toBe(0)->and(($this->s->line)('B-1')->status)->toBe('returned');
});
