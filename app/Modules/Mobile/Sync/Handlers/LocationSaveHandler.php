<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync\Handlers;

use App\Modules\Mobile\Services\CurrentMobileContext;
use App\Modules\Mobile\Sync\OperationHandler;
use App\Modules\Mobile\Sync\OperationResult;
use App\Modules\Mobile\Sync\PackageRows;
use App\Modules\Stock\Actions\CreateStockLocationAction;
use App\Modules\Stock\Actions\UpdateStockLocationAction;
use App\Modules\Stock\DTOs\CreateStockLocationData;
use App\Modules\Stock\DTOs\UpdateStockLocationData;
use App\Modules\Stock\Models\StockLocation;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

/**
 * `location.save` : créer (identifiant tiré sur l'appareil, hors ligne) ou modifier un emplacement d'un dépôt servi,
 * par les Actions du back-office (hiérarchie, audit). Droits `stock_locations.create` / `.update`. Code et code-barres
 * uniques dans le dépôt : une collision au retour du réseau est refusée avec son motif, jamais fusionnée.
 */
final readonly class LocationSaveHandler implements OperationHandler
{
    public function __construct(private CreateStockLocationAction $create, private UpdateStockLocationAction $update) {}

    public function type(): string
    {
        return 'location.save';
    }

    public function apply(array $operation, CurrentMobileContext $context): OperationResult
    {
        $payload = (array) ($operation['payload'] ?? []);
        $depotId = $payload['depotId'] ?? null;
        if (! is_string($depotId) || ! in_array($depotId, $context->depotIds(), true)) {
            throw new NotFoundHttpException('Dépôt introuvable.');
        }
        $id = is_string($payload['locationId'] ?? null) ? mb_strtoupper($payload['locationId']) : null;
        $existing = $id === null ? null : StockLocation::whereKey($id)->first();
        if ($existing !== null && $existing->depot_id !== $depotId) {
            throw new NotFoundHttpException('Emplacement introuvable dans ce dépôt.');
        }
        if (! $context->can($existing === null ? 'stock_locations.create' : 'stock_locations.update')) {
            throw new AccessDeniedHttpException('Vous n’avez pas le droit de '.($existing === null ? 'créer' : 'modifier').' un emplacement.');
        }

        $data = Validator::make($payload, [
            'locationId' => ['required', 'string', 'ulid'],
            'code' => ['required', 'string', 'max:64', Rule::unique('stock_locations', 'location_code')->where('depot_id', $depotId)->ignore($existing?->id)],
            'barcode' => ['nullable', 'string', 'max:128', Rule::unique('stock_locations', 'barcode')->where('depot_id', $depotId)->ignore($existing?->id)],
            'zone' => ['nullable', 'string', 'max:64'], 'aisle' => ['nullable', 'string', 'max:32'], 'rack' => ['nullable', 'string', 'max:32'], 'level' => ['nullable', 'string', 'max:32'],
            'parentId' => ['nullable', 'string', 'ulid'],
            'status' => ['nullable', 'string', Rule::in((array) config('mobile.depot.manageable_location_statuses'))],
        ], ['code.unique' => 'Ce code d’emplacement existe déjà dans ce dépôt.', 'barcode.unique' => 'Ce code-barres existe déjà dans ce dépôt.'])->validate();

        $fields = ['locationCode' => trim($data['code']), 'barcode' => self::blank($data['barcode'] ?? null), 'zoneCode' => self::blank($data['zone'] ?? null),
            'aisle' => self::blank($data['aisle'] ?? null), 'rack' => self::blank($data['rack'] ?? null), 'level' => self::blank($data['level'] ?? null),
            'parentLocationId' => $data['parentId'] ?? null];
        $audit = $context->auditContext();
        $location = $existing === null
            ? $this->create->execute(new CreateStockLocationData(
                depotId: $depotId, locationCode: $fields['locationCode'], status: $data['status'] ?? 'active', parentLocationId: $fields['parentLocationId'],
                zoneCode: $fields['zoneCode'], aisle: $fields['aisle'], rack: $fields['rack'], level: $fields['level'], barcode: $fields['barcode'], id: $id,
            ), $audit)
            : $this->update->execute($existing, UpdateStockLocationData::fromValidated([...$fields, ...(isset($data['status']) ? ['status' => $data['status']] : [])]), $audit);

        return OperationResult::accepted(PackageRows::location($location));
    }

    private static function blank(?string $value): ?string
    {
        $value = $value === null ? null : trim($value);

        return $value === '' ? null : $value;
    }
}
