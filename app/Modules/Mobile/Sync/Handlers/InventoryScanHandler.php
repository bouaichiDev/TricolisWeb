<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync\Handlers;

use App\Modules\DepotFlows\Actions\PackageInventories;
use App\Modules\DepotFlows\Models\PackageInventory;
use App\Modules\Mobile\Services\CurrentMobileContext;
use App\Modules\Mobile\Sync\ApplyOperations;
use App\Modules\Mobile\Sync\OperationHandler;
use App\Modules\Mobile\Sync\OperationResult;
use Illuminate\Support\Facades\Validator;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

/** `inventory.scan` : un scan tel que saisi (doublons et codes inconnus gardés). Droit `inventory.count`, dépôt servi au compte. */
final readonly class InventoryScanHandler implements OperationHandler
{
    public function __construct(private PackageInventories $inventories) {}

    public function type(): string
    {
        return 'inventory.scan';
    }

    public function apply(array $operation, CurrentMobileContext $context): OperationResult
    {
        if (! $context->can('inventory.count')) {
            throw new AccessDeniedHttpException('Vous n’avez pas le droit d’inventorier.');
        }
        $data = Validator::make((array) ($operation['payload'] ?? []), ['inventoryId' => ['required', 'string', 'ulid'], 'depotId' => ['required', 'string', 'ulid'], 'scanId' => ['required', 'string', 'ulid'], 'code' => ['required', 'string', 'max:128'], 'locationId' => ['nullable', 'string', 'ulid'], 'entryMode' => ['nullable', 'string', 'max:16']])->validate();
        if (! in_array($data['depotId'], $context->depotIds(), true)) {
            throw new NotFoundHttpException('Dépôt introuvable.');
        }
        $scan = $this->inventories->scan(self::session($context, $data), mb_strtoupper($data['scanId']), trim($data['code']), $data['locationId'] ?? null, $data['entryMode'] ?? null,
            ApplyOperations::deviceTime($operation['occurredAtDevice'] ?? null) ?? now(), $context->auditContext());

        return OperationResult::accepted(['id' => $scan->id, 'inventoryId' => $scan->package_inventory_id, 'packageId' => $scan->package_id, 'code' => $scan->code]);
    }

    /** @param  array<string, mixed>  $data */
    private static function session(CurrentMobileContext $context, array $data): PackageInventory
    {
        return PackageInventory::where('organization_id', $context->organizationId())->where('depot_id', $data['depotId'])->whereKey(mb_strtoupper((string) $data['inventoryId']))->first()
            ?? throw new NotFoundHttpException('Inventaire introuvable dans ce dépôt.');
    }
}
