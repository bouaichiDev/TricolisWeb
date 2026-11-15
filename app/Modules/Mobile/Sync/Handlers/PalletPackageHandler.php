<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync\Handlers;

use App\Modules\Mobile\Services\CurrentMobileContext;
use App\Modules\Mobile\Sync\DepotPallets;
use App\Modules\Mobile\Sync\EntryMode;
use App\Modules\Mobile\Sync\OperationHandler;
use App\Modules\Mobile\Sync\OperationResult;
use App\Modules\Mobile\Sync\PalletScope;
use App\Modules\Pallets\Actions\PalletContent;
use Illuminate\Support\Facades\Validator;

/**
 * `pallet.package.add` : mettre un colis du dépôt sur une palette (il quitte son autre palette s'il en avait une).
 * Le même geste rejoué ne réécrit rien.
 */
class PalletPackageHandler implements OperationHandler
{
    public function __construct(protected readonly PalletScope $scope, protected readonly PalletContent $content, protected readonly DepotPallets $pallets) {}

    public function type(): string
    {
        return 'pallet.package.add';
    }

    public function apply(array $operation, CurrentMobileContext $context): OperationResult
    {
        $payload = (array) ($operation['payload'] ?? []);
        $depotId = $this->scope->depot($context, $payload['depotId'] ?? null);
        $data = Validator::make($payload, [
            'palletId' => ['required', 'string', 'ulid'],
            'packageId' => ['required_without:packageBarcode', 'nullable', 'string', 'ulid'],
            'packageBarcode' => ['required_without:packageId', 'nullable', 'string', 'max:128'],
            'entryMode' => EntryMode::rules(),
        ])->validate();
        $pallet = $this->scope->pallet($context, $depotId, mb_strtoupper($data['palletId']));
        $package = $this->scope->package($context, $depotId, $data['packageId'] ?? null, $data['packageBarcode'] ?? null);

        return OperationResult::accepted($this->pallets->one($this->change($pallet, $package, $context, $data['entryMode'] ?? null)));
    }

    protected function change(mixed $pallet, mixed $package, CurrentMobileContext $context, ?string $entryMode): mixed
    {
        return $this->content->add($pallet, $package, $context->auditContext(), $entryMode);
    }
}
