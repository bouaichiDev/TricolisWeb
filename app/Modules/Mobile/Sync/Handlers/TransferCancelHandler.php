<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync\Handlers;

use App\Modules\DepotFlows\Actions\PrepareDepotTransfer;
use App\Modules\Mobile\Services\CurrentMobileContext;
use App\Modules\Mobile\Sync\OperationHandler;
use App\Modules\Mobile\Sync\OperationResult;
use App\Modules\Mobile\Sync\TransferScope;

/** `depot.transfer.cancel` : annuler un transfert encore en préparation, avec un motif ; les colis restent au départ. */
final readonly class TransferCancelHandler implements OperationHandler
{
    public function __construct(private TransferScope $scope, private PrepareDepotTransfer $action) {}

    public function type(): string
    {
        return 'depot.transfer.cancel';
    }

    public function apply(array $operation, CurrentMobileContext $context): OperationResult
    {
        $data = $this->scope->payload($operation, $context, ['reason' => ['required', 'string', 'min:3', 'max:500']]);
        $transfer = $this->action->cancel($this->scope->transfer($context, $data), $data['reason'], $context->auditContext());

        return OperationResult::accepted(TransferScope::row($transfer, $data['depotId']));
    }
}
