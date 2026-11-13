<?php

use App\Modules\Audit\Models\AuditLog;
use App\Modules\Customers\Models\Customer;
use App\Modules\Mobile\Sync\Referentials;
use App\Modules\PackageAnomalies\Models\PackageAnomaly;
use App\Modules\Receptions\Models\ReceptionPackage;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\Support\MobileUsers;
use Tests\Support\Receptions;

/**
 * Écarts 3 et 8 : un colis constaté endommagé depuis l'application porte une cause codée
 * (`receptions.damage_causes`), et ouvre une anomalie « endommagé » (source `reception`),
 * une seule, même si l'opération est rejouée ou le colis reconstaté. Un manquant n'en ouvre pas.
 */
beforeEach(function (): void {
    $this->seed();
    $this->org = authOrganization();
    [, $this->depot] = MobileUsers::depotAgent($this->org);
    $customer = Customer::factory()->create(['organization_id' => $this->org->id, 'code' => 'ikea']);
    $this->reception = Receptions::reception($customer, $this->depot, '45879', ['B-1', 'B-2']);
    $this->headers = MobileUsers::headers($this, 'agent@depot.test');
    $this->check = fn (array $payload, ?int $version = null): array => [
        'operationId' => (string) Str::uuid(), 'type' => 'reception.package.check', 'dependsOn' => [],
        'target' => ['type' => 'reception', 'id' => $this->reception->id], 'entityVersion' => $version,
        'occurredAtDevice' => '2026-11-13T08:00:00+01:00',
        'payload' => ['receptionId' => $this->reception->id, 'packageBarcode' => 'B-1', 'presence' => 'received', 'condition' => 'damaged', ...$payload],
    ];
    $this->push = fn (array $operation): array => $this->withHeaders($this->headers)
        ->postJson('/api/v1/mobile/sync/operations', ['protocol' => 1, 'operations' => [$operation]])->assertOk()->json('results.0');
    $this->link = fn (string $barcode): ReceptionPackage => ReceptionPackage::whereHas('package', fn ($q) => $q->where('barcode', $barcode))->sole();
    $this->anomalies = fn (string $barcode): int => PackageAnomaly::where('package_id', ($this->link)($barcode)->package_id)->count();
});

it('sert les causes codées à l’application', function (): void {
    $causes = collect(app(Referentials::class)->all()['settings']['receptions']['damageCauses']);

    expect($causes->pluck('code')->all())->toBe(['crushed', 'torn', 'wet', 'pierced', 'missing_parts', 'other'])
        ->and($causes->firstWhere('code', 'crushed'))->toBe(['code' => 'crushed', 'label' => 'Écrasé', 'requiresComment' => false])
        ->and($causes->firstWhere('code', 'other')['requiresComment'])->toBeTrue();
});

it('exige une cause connue pour un colis endommagé', function (array $payload): void {
    expect(($this->push)(($this->check)($payload)))->toMatchArray(['result' => 'rejected', 'code' => 'invalid'])
        ->and(($this->link)('B-1')->checked_at)->toBeNull()
        ->and(($this->anomalies)('B-1'))->toBe(0);
})->with([
    'sans cause' => [['comment' => 'Carton enfoncé']],
    'cause inconnue' => [['causeCode' => 'tombe_du_camion', 'comment' => 'Carton enfoncé']],
    '« Autre » sans commentaire' => [['causeCode' => 'other']],
    'cause sur un colis intact' => [['condition' => 'intact', 'causeCode' => 'crushed']],
]);

it('ouvre une anomalie « endommagé » avec la cause et le commentaire, auditée avec le constat', function (): void {
    $movements = DB::table('stock_movements')->count();

    $result = ($this->push)(($this->check)(['causeCode' => 'crushed', 'comment' => 'Coin enfoncé']));

    $anomaly = PackageAnomaly::where('package_id', ($this->link)('B-1')->package_id)->sole();
    $audit = AuditLog::where('action', 'reception_package.checked')->where('entity_id', ($this->link)('B-1')->id)->sole();
    expect($result['result'])->toBe('accepted')
        ->and($anomaly->only(['anomaly_type', 'status', 'source', 'depot_id']))->toBe(['anomaly_type' => 'damaged', 'status' => 'open', 'source' => 'reception', 'depot_id' => $this->depot->id])
        ->and($anomaly->reason)->toBe('Constat de réception IKEA-45879 : Écrasé. Coin enfoncé')
        ->and($audit->new_values)->toMatchArray(['condition' => 'damaged', 'causeCode' => 'crushed', 'anomalyId' => $anomaly->id])
        ->and($result['data']['anomaly'])->toMatchArray(['id' => $anomaly->id, 'type' => 'damaged', 'label' => 'Endommagé', 'status' => 'open'])
        // Une anomalie ne touche jamais au stock comptable.
        ->and(DB::table('stock_movements')->count())->toBe($movements);
});

it('accepte une cause précise sans commentaire', function (): void {
    expect(($this->push)(($this->check)(['causeCode' => 'wet']))['result'])->toBe('accepted')
        ->and(PackageAnomaly::sole()->reason)->toBe('Constat de réception IKEA-45879 : Mouillé');
});

it('n’ouvre qu’une anomalie, opération rejouée ou colis reconstaté', function (): void {
    $operation = ($this->check)(['causeCode' => 'torn', 'comment' => 'Ouvert']);
    ($this->push)($operation);
    ($this->push)($operation);

    // Corrigé en intact, puis de nouveau endommagé : l'anomalie encore ouverte est reprise.
    ($this->push)(($this->check)(['condition' => 'intact'], ($this->link)('B-1')->version));
    $again = ($this->push)(($this->check)(['causeCode' => 'pierced', 'comment' => 'Trou'], ($this->link)('B-1')->version));

    expect($again['result'])->toBe('accepted')
        ->and(($this->anomalies)('B-1'))->toBe(1)
        ->and(AuditLog::where('action', 'package_anomaly.opened')->count())->toBe(1);
});

it('n’ouvre aucune anomalie pour un colis manquant', function (): void {
    $result = ($this->push)(($this->check)(['packageBarcode' => 'B-2', 'presence' => 'missing', 'condition' => 'unknown']));

    expect($result['result'])->toBe('accepted')
        ->and($result['data']['anomaly'])->toBeNull()
        ->and(PackageAnomaly::count())->toBe(0);
});
