<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync\Handlers;

use App\Modules\DepotFlows\Actions\PrepareDepotTransfer;
use App\Modules\Mobile\Services\CurrentMobileContext;
use App\Modules\Mobile\Sync\OperationHandler;
use App\Modules\Mobile\Sync\OperationResult;
use App\Modules\Mobile\Sync\TransferScope;

/** `depot.transfer.package` : mettre (`present: true`) ou retirer un colis du transfert en préparation. */
final readonly class TransferPackageHandler implements OperationHandler
{
    public function __construct(private TransferScope $scope, private PrepareDepotTransfer $action) {}

    public function type(): string
    {
        return 'depot.transfer.package';
    }

    public function apply(array $operation, CurrentMobileContext $context): OperationResult
    {
        $data = $this->scope->payload($operation, $context, ['packageId' => ['nullable', 'required_without:packageBarcode', 'string', 'ulid'], 'packageBarcode' => ['nullable', 'string', 'max:128'], 'present' => ['required', 'boolean']]);
        $transfer = $this->scope->transfer($context, $data);
        $transfer = $this->action->content($transfer, $this->scope->package($context, $transfer, $data), (bool) $data['present'], $context->auditContext());

        return OperationResult::accepted(TransferScope::row($transfer, $data['depotId']));
    }
}
