<?php

use App\Modules\Audit\Models\AuditLog;
use App\Modules\PackageAnomalies\Models\PackageAnomaly;
use App\Modules\Stock\Models\StockBalance;
use App\Modules\Stock\Models\StockMovement;
use App\Modules\Tours\Models\TourReturnLine;
use Tests\Support\DriverLoading;
use Tests\Support\PackageAnomalies;

/**
 * L'anomalie naît à la clôture du retour et à la confirmation d'un colis abîmé.
 * **Jamais** elle ne touche au stock comptable : ni solde, ni mouvement.
 */
beforeEach(function (): void {
    $this->seed();
    $this->s = PackageAnomalies::scenario($this);
});

it('ouvre une anomalie pour chaque colis non retrouvé à la clôture, dans la même transaction', function (): void {
    PackageAnomalies::closeWithMissing($this, $this->s);
    $anomaly = PackageAnomaly::sole();
    $line = ($this->s->line)('B-1');

    expect($anomaly->only(['organization_id', 'package_id', 'order_service_package_id', 'tour_id', 'depot_id', 'anomaly_type', 'status', 'source', 'reason']))->toBe([
        'organization_id' => $this->s->org->id, 'package_id' => $line->package_id, 'order_service_package_id' => $line->id, 'tour_id' => $this->s->tour->id,
        'depot_id' => $this->s->tour->depot_id, 'anomaly_type' => 'missing', 'status' => 'open', 'source' => 'tour_return', 'reason' => 'Introuvable au quai',
    ])->and($anomaly->tour_return_line_id)->toBe(TourReturnLine::sole()->id)
        ->and($anomaly->opened_by)->not->toBeNull()->and($anomaly->opened_at)->not->toBeNull()
        ->and(AuditLog::where('action', 'package_anomaly.opened')->sole()->new_values)
        ->toMatchArray(['status' => 'open', 'type' => 'missing', 'source' => 'tour_return', 'packageId' => $line->package_id, 'tourId' => $this->s->tour->id]);
});

it('n’en ouvre pas une seconde au rejeu de la clôture', function (): void {
    PackageAnomalies::closeWithMissing($this, $this->s);
    $operation = DriverLoading::operation('depot.return.close', $this->s->tour, ['reason' => 'Rejeu']);

    PackageAnomalies::sync($this, $this->s, 'depot', [$operation]);
    PackageAnomalies::sync($this, $this->s, 'depot', [$operation]);

    expect(PackageAnomaly::count())->toBe(1)->and(AuditLog::where('action', 'package_anomaly.opened')->count())->toBe(1);
});

it('rattache à la tournée une anomalie ouverte à la main avant la clôture, sans en ouvrir une autre', function (): void {
    PackageAnomalies::operation($this, $this->s, 'driver', 'tour.package.load', ['packageBarcode' => 'B-1']);
    PackageAnomalies::admin()->postJson('/api/v1/package-anomalies', ['packageId' => ($this->s->package)('B-1')->id, 'type' => 'missing', 'reason' => 'Signalé par le quai'])->assertCreated();

    PackageAnomalies::closeWithMissing($this, $this->s);

    expect(PackageAnomaly::sole()->only(['source', 'reason', 'tour_id', 'order_service_package_id']))->toBe([
        'source' => 'manual', 'reason' => 'Signalé par le quai', 'tour_id' => $this->s->tour->id, 'order_service_package_id' => ($this->s->line)('B-1')->id,
    ]);
});

it('n’ouvre rien pour un colis retrouvé avant la clôture', function (): void {
    PackageAnomalies::operation($this, $this->s, 'driver', 'tour.package.load', ['packageBarcode' => 'B-1']);
    PackageAnomalies::operation($this, $this->s, 'driver', 'tour.return.submit', ['reason' => 'Fin du déchargement']);
    PackageAnomalies::operation($this, $this->s, 'depot', 'depot.return.confirm', ['packageBarcode' => 'B-1', 'condition' => 'ok']);
    [$closed] = PackageAnomalies::operation($this, $this->s, 'depot', 'depot.return.close');

    expect($closed['result'])->toBe('accepted')->and(PackageAnomaly::count())->toBe(0);
});

it('ouvre une anomalie « endommagé » à la confirmation d’un colis abîmé, sans bloquer le dépôt', function (): void {
    PackageAnomalies::operation($this, $this->s, 'driver', 'tour.package.load', ['packageBarcode' => 'B-1']);
    [$confirmed] = PackageAnomalies::operation($this, $this->s, 'depot', 'depot.return.confirm', ['packageBarcode' => 'B-1', 'condition' => 'damaged', 'reason' => 'Carton écrasé']);
    $line = ($this->s->line)('B-1');

    expect($confirmed['result'])->toBe('accepted')->and($line->status)->toBe('returned')
        ->and(PackageAnomaly::sole()->only(['anomaly_type', 'status', 'source', 'reason', 'order_service_package_id']))->toBe([
            'anomaly_type' => 'damaged', 'status' => 'open', 'source' => 'tour_return', 'reason' => 'Carton écrasé', 'order_service_package_id' => $line->id,
        ]);
});

it('ne change ni le solde ni les mouvements de stock à l’ouverture ni à la clôture avec manque', function (): void {
    $link = PackageAnomalies::linkToStock(($this->s->package)('B-1'), '2', '10');
    $movements = StockMovement::count();
    $columns = ['quantity', 'reserved_quantity', 'available_quantity'];
    $balance = StockBalance::where('stock_item_id', $link->item->id)->sole()->only($columns);

    PackageAnomalies::closeWithMissing($this, $this->s);
    PackageAnomalies::admin()->postJson('/api/v1/package-anomalies', ['packageId' => ($this->s->package)('B-2')->id, 'type' => 'damaged', 'reason' => 'Coin enfoncé'])->assertCreated();

    expect(PackageAnomaly::count())->toBe(2)->and(StockMovement::count())->toBe($movements)
        ->and(StockBalance::where('stock_item_id', $link->item->id)->sole()->only($columns))->toBe($balance);
});
