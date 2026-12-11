<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync\Handlers;

use App\Modules\Mobile\Services\CurrentMobileContext;
use App\Modules\Mobile\Sync\DepotPallets;
use App\Modules\Mobile\Sync\OperationHandler;
use App\Modules\Mobile\Sync\OperationResult;
use App\Modules\Mobile\Sync\PalletScope;
use App\Modules\Pallets\Actions\CreatePallet;
use Illuminate\Support\Facades\Validator;

/** `pallet.create` : une palette vide, créée sur l'appareil (identifiant ULID tiré hors ligne). */
final readonly class PalletCreateHandler implements OperationHandler
{
    public function __construct(private PalletScope $scope, private CreatePallet $create, private DepotPallets $pallets) {}

    public function type(): string
    {
        return 'pallet.create';
    }

    public function apply(array $operation, CurrentMobileContext $context): OperationResult
    {
        $payload = (array) ($operation['payload'] ?? []);
        $depotId = $this->scope->depot($context, $payload['depotId'] ?? null);
        $data = Validator::make($payload, ['palletId' => ['required', 'string', 'ulid']])->validate();

        return OperationResult::accepted($this->pallets->one($this->create->execute(mb_strtoupper($data['palletId']), $depotId, $context->auditContext())));
    }
}
