<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync\Handlers;

use App\Modules\DepotFlows\Actions\PrepareDepotTransfer;
use App\Modules\Mobile\Services\CurrentMobileContext;
use App\Modules\Mobile\Sync\OperationHandler;
use App\Modules\Mobile\Sync\OperationResult;
use App\Modules\Mobile\Sync\TransferScope;

/** `depot.transfer.create` : un transfert vers un autre dépôt, créé au départ (identifiant ULID tiré hors ligne). */
final readonly class TransferCreateHandler implements OperationHandler
{
    public function __construct(private TransferScope $scope, private PrepareDepotTransfer $action) {}

    public function type(): string
    {
        return 'depot.transfer.create';
    }

    public function apply(array $operation, CurrentMobileContext $context): OperationResult
    {
        $data = $this->scope->payload($operation, $context, ['toDepotId' => ['required', 'string', 'ulid'], 'transport' => ['nullable', 'string', 'max:128'], 'remark' => ['nullable', 'string', 'max:500']]);
        $transfer = $this->action->create(mb_strtoupper($data['transferId']), $data['depotId'], $data['toDepotId'], $data['transport'] ?? null, $data['remark'] ?? null, $context->auditContext());

        return OperationResult::accepted(TransferScope::row($transfer, $data['depotId']));
    }
}
