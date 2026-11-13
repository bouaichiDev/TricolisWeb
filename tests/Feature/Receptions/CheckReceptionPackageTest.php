<?php

use App\Modules\Audit\Models\AuditLog;
use App\Modules\Orders\Models\Order;
use App\Modules\PackageAnomalies\Models\PackageAnomaly;
use App\Modules\Packages\Models\Package;
use App\Modules\Receptions\Actions\CheckReceptionPackage;
use App\Modules\Receptions\DTOs\CheckReceptionPackageData;
use App\Modules\Receptions\Exceptions\ReceptionConflict;
use App\Modules\Receptions\Models\ReceptionPackage;
use App\Modules\Receptions\Services\ReceptionScope;
use App\Shared\Support\AuditContext;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;
use Tests\Support\Receptions;

/**
 * Constat d'un colis existant : présence et état, jamais de création ; le
 * serveur arbitre deux agents qui constatent le même colis.
 */
beforeEach(function (): void {
    $this->seed();
    $this->r = Receptions::scenario();
    $this->check = fn (array $data, ?string $receptionId = null) => app(CheckReceptionPackage::class)->execute(
        app(ReceptionScope::class)->reception($receptionId ?? $this->r->reception->id, $this->r->agent, $this->r->organizationId, true),
        CheckReceptionPackageData::fromArray($data),
        new AuditContext($this->r->organizationId, $this->r->agent),
    );
});

it('constate un colis reçu, manquant ou endommagé, et lance la réception', function (string $presence, string $condition, ?string $comment): void {
    $link = ($this->check)(['packageBarcode' => 'B-1', 'presence' => $presence, 'condition' => $condition, 'comment' => $comment]);

    expect($link->presence->value)->toBe($presence)->and($link->condition->value)->toBe($condition)
        ->and($link->status)->toBe('checked')->and($link->version)->toBe(2)
        ->and($link->checked_by)->toBe($this->r->agent->id)
        ->and($this->r->reception->fresh()->status)->toBe('in_progress');
})->with([
    'reçu intact' => ['received', 'intact', null],
    'manquant' => ['missing', 'unknown', null],
    'reçu endommagé' => ['received', 'damaged', 'Carton enfoncé'],
]);

it('refuse un constat incohérent, un colis étranger ou inconnu, une réception clôturée', function (string $case): void {
    [$data, $field] = match ($case) {
        'endommagé sans commentaire' => [['packageBarcode' => 'B-1', 'presence' => 'received', 'condition' => 'damaged'], 'comment'],
        'manquant endommagé' => [['packageBarcode' => 'B-1', 'presence' => 'missing', 'condition' => 'damaged', 'comment' => 'x'], 'condition'],
        'colis d’un autre client' => [['packageBarcode' => 'OTHER-1', 'presence' => 'received', 'condition' => 'intact'], 'packageBarcode'],
        'code inconnu' => [['packageBarcode' => 'NOPE', 'presence' => 'received', 'condition' => 'intact'], 'packageBarcode'],
        'réception clôturée' => [tap(['packageBarcode' => 'B-1', 'presence' => 'received', 'condition' => 'intact'], fn () => $this->r->reception->update(['status' => 'closed'])), 'status'],
    };
    $counts = [Package::count(), Order::count(), ReceptionPackage::count()];

    expect(fn () => ($this->check)($data))->toThrow(fn (ValidationException $e) => expect($e->errors())->toHaveKey($field));
    expect([Package::count(), Order::count(), ReceptionPackage::count()])->toBe($counts);
})->with(['endommagé sans commentaire', 'manquant endommagé', 'colis d’un autre client', 'code inconnu', 'réception clôturée']);

it('cache la réception d’un dépôt que l’agent ne sert pas', function (): void {
    expect(fn () => ($this->check)(['packageBarcode' => 'B-1', 'presence' => 'received', 'condition' => 'intact'], $this->r->foreignReception->id))
        ->toThrow(NotFoundHttpException::class);
});

it('refuse un constat fait sur une version périmée, sans rien écraser', function (): void {
    ($this->check)(['packageBarcode' => 'B-1', 'presence' => 'received', 'condition' => 'intact', 'expectedVersion' => 1]);

    expect(fn () => ($this->check)(['packageBarcode' => 'B-1', 'presence' => 'missing', 'condition' => 'unknown', 'expectedVersion' => 1]))
        ->toThrow(ReceptionConflict::class);
    expect(ReceptionPackage::whereHas('package', fn ($q) => $q->where('barcode', 'B-1'))->sole()->presence->value)->toBe('received');
});

it('ne réécrit rien quand le même constat est rejoué', function (): void {
    $data = ['packageBarcode' => 'B-1', 'presence' => 'received', 'condition' => 'intact'];

    ($this->check)($data);
    $again = ($this->check)($data);

    expect($again->version)->toBe(2)
        ->and(AuditLog::where('action', 'reception_package.checked')->count())->toBe(1);
});

it('ouvre aussi l’anomalie « endommagé » d’un constat du back-office, sans cause codée', function (): void {
    $link = ($this->check)(['packageBarcode' => 'B-1', 'presence' => 'received', 'condition' => 'damaged', 'comment' => 'Carton enfoncé']);

    expect(PackageAnomaly::where('package_id', $link->package_id)->sole()->only(['anomaly_type', 'source']))->toBe(['anomaly_type' => 'damaged', 'source' => 'reception'])
        ->and(PackageAnomaly::sole()->reason)->toEndWith(' : Carton enfoncé');
});
