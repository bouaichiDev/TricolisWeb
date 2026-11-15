<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync\Handlers;

use App\Modules\DepotFlows\Actions\ShipDepotTransfer;
use App\Modules\Mobile\Services\CurrentMobileContext;
use App\Modules\Mobile\Sync\OperationHandler;
use App\Modules\Mobile\Sync\OperationResult;
use App\Modules\Mobile\Sync\TransferScope;

/** `depot.transfer.ship` : expédier les colis chargés ; une réception attendue naît au dépôt d'arrivée. */
final readonly class TransferShipHandler implements OperationHandler
{
    public function __construct(private TransferScope $scope, private ShipDepotTransfer $action) {}

    public function type(): string
    {
        return 'depot.transfer.ship';
    }

    public function apply(array $operation, CurrentMobileContext $context): OperationResult
    {
        $data = $this->scope->payload($operation, $context, ['transport' => ['nullable', 'string', 'max:128']]);
        $transfer = $this->action->execute($this->scope->transfer($context, $data), $data['transport'] ?? null, $context->auditContext());

        return OperationResult::accepted(TransferScope::row($transfer, $data['depotId']));
    }
}
