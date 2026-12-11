<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync\Handlers;

use App\Modules\DepotFlows\Actions\PackageInventories;
use App\Modules\DepotFlows\Queries\InventoryRows;
use App\Modules\Mobile\Services\CurrentMobileContext;
use App\Modules\Mobile\Sync\OperationHandler;
use App\Modules\Mobile\Sync\OperationResult;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

/** `inventory.open` : ouvrir une session (dépôt, zone ou emplacement) ; la liste attendue est figée. Droit `inventory.count`, dépôt servi au compte. */
final readonly class InventoryOpenHandler implements OperationHandler
{
    public function __construct(private PackageInventories $inventories) {}

    public function type(): string
    {
        return 'inventory.open';
    }

    public function apply(array $operation, CurrentMobileContext $context): OperationResult
    {
        if (! $context->can('inventory.count')) {
            throw new AccessDeniedHttpException('Vous n’avez pas le droit d’inventorier.');
        }
        $data = Validator::make((array) ($operation['payload'] ?? []), ['inventoryId' => ['required', 'string', 'ulid'], 'depotId' => ['required', 'string', 'ulid'], 'scope' => ['required', 'string', Rule::in(PackageInventories::SCOPES)], 'zoneCode' => ['nullable', 'required_if:scope,zone', 'string', 'max:64'], 'locationId' => ['nullable', 'required_if:scope,location', 'string', 'ulid']])->validate();
        if (! in_array($data['depotId'], $context->depotIds(), true)) {
            throw new NotFoundHttpException('Dépôt introuvable.');
        }
        $session = $this->inventories->open(mb_strtoupper($data['inventoryId']), $data['depotId'], $data['scope'], $data['scope'] === 'zone' ? $data['zoneCode'] : null,
            $data['scope'] === 'location' ? $data['locationId'] : null, $context->auditContext());

        return OperationResult::accepted(InventoryRows::row($session));
    }
}
