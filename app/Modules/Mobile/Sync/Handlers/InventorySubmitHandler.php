<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync\Handlers;

use App\Modules\DepotFlows\Actions\PackageInventories;
use App\Modules\DepotFlows\Models\PackageInventory;
use App\Modules\DepotFlows\Queries\InventoryRows;
use App\Modules\Mobile\Services\CurrentMobileContext;
use App\Modules\Mobile\Sync\OperationHandler;
use App\Modules\Mobile\Sync\OperationResult;
use Illuminate\Support\Facades\Validator;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

/** `inventory.submit` : soumettre la session ; les écarts sont calculés, rien n'est corrigé. Droit `inventory.count`, dépôt servi au compte. */
final readonly class InventorySubmitHandler implements OperationHandler
{
    public function __construct(private PackageInventories $inventories) {}

    public function type(): string
    {
        return 'inventory.submit';
    }

    public function apply(array $operation, CurrentMobileContext $context): OperationResult
    {
        if (! $context->can('inventory.count')) {
            throw new AccessDeniedHttpException('Vous n’avez pas le droit d’inventorier.');
        }
        $data = Validator::make((array) ($operation['payload'] ?? []), ['inventoryId' => ['required', 'string', 'ulid'], 'depotId' => ['required', 'string', 'ulid']])->validate();
        if (! in_array($data['depotId'], $context->depotIds(), true)) {
            throw new NotFoundHttpException('Dépôt introuvable.');
        }
        $session = $this->inventories->submit(self::session($context, $data), $context->auditContext());

        return OperationResult::accepted(InventoryRows::row($session));
    }

    /** @param  array<string, mixed>  $data */
    private static function session(CurrentMobileContext $context, array $data): PackageInventory
    {
        return PackageInventory::where('organization_id', $context->organizationId())->where('depot_id', $data['depotId'])->whereKey(mb_strtoupper((string) $data['inventoryId']))->first()
            ?? throw new NotFoundHttpException('Inventaire introuvable dans ce dépôt.');
    }
}
