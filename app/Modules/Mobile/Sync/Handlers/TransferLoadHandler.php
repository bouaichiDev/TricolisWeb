<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync\Handlers;

use App\Modules\DepotFlows\Actions\PrepareDepotTransfer;
use App\Modules\Mobile\Services\CurrentMobileContext;
use App\Modules\Mobile\Sync\OperationHandler;
use App\Modules\Mobile\Sync\OperationResult;
use App\Modules\Mobile\Sync\TransferScope;

/** `depot.transfer.load` : le scan au départ d'un colis prévu ; un colis hors transfert est refusé, jamais ajouté. */
final readonly class TransferLoadHandler implements OperationHandler
{
    public function __construct(private TransferScope $scope, private PrepareDepotTransfer $action) {}

    public function type(): string
    {
        return 'depot.transfer.load';
    }

    public function apply(array $operation, CurrentMobileContext $context): OperationResult
    {
        $data = $this->scope->payload($operation, $context, ['packageId' => ['nullable', 'required_without:packageBarcode', 'string', 'ulid'], 'packageBarcode' => ['nullable', 'string', 'max:128'], 'entryMode' => ['nullable', 'string', 'max:16']]);
        $transfer = $this->scope->transfer($context, $data);
        $transfer = $this->action->load($transfer, $this->scope->package($context, $transfer, $data), $data['entryMode'] ?? null, $context->auditContext());

        return OperationResult::accepted(TransferScope::row($transfer, $data['depotId']));
    }
}
