<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync\Handlers;

use App\Modules\Mobile\Services\CurrentMobileContext;
use App\Modules\Mobile\Sync\DepotLocations;
use App\Modules\Mobile\Sync\DepotPallets;
use App\Modules\Mobile\Sync\EntryMode;
use App\Modules\Mobile\Sync\OperationHandler;
use App\Modules\Mobile\Sync\OperationResult;
use App\Modules\Mobile\Sync\PalletScope;
use App\Modules\Pallets\Actions\PalletContent;
use App\Modules\Pallets\Actions\StorePallet;
use App\Modules\Pallets\Exceptions\PalletLocationConflict;
use Illuminate\Support\Facades\Validator;

/**
 * `pallet.store` : placer ou déplacer une palette à un emplacement de son dépôt (où l'on peut ranger) ; ses colis
 * suivent. L'emplacement vu par l'agent arbitre : déplacée entre-temps, conflit avec l'état serveur.
 * `dismantle: true` démonte la palette à la place (ses colis restent où ils sont).
 */
final readonly class PalletStoreHandler implements OperationHandler
{
    public function __construct(private PalletScope $scope, private StorePallet $store, private PalletContent $content, private DepotPallets $pallets) {}

    public function type(): string
    {
        return 'pallet.store';
    }

    public function apply(array $operation, CurrentMobileContext $context): OperationResult
    {
        $payload = (array) ($operation['payload'] ?? []);
        $depotId = $this->scope->depot($context, $payload['depotId'] ?? null);
        $data = Validator::make($payload, [
            'palletId' => ['required', 'string', 'ulid'],
            'dismantle' => ['sometimes', 'boolean'],
            'locationId' => ['exclude_if:dismantle,true', 'required_without:locationBarcode', 'nullable', 'string', 'ulid'],
            'locationBarcode' => ['exclude_if:dismantle,true', 'required_without:locationId', 'nullable', 'string', 'max:128'],
            'expectedLocationId' => ['exclude_if:dismantle,true', 'present', 'nullable', 'string', 'ulid'],
            'entryMode' => EntryMode::rules(),
        ])->validate();
        $pallet = $this->scope->pallet($context, $depotId, mb_strtoupper($data['palletId']));

        if (($data['dismantle'] ?? false) === true) {
            return OperationResult::accepted($this->pallets->one($this->content->dismantle($pallet, $context->auditContext())));
        }

        $location = DepotLocations::storable($depotId, $data['locationId'] ?? null, $data['locationBarcode'] ?? null);
        try {
            $stored = $this->store->execute($pallet, $location, $data['expectedLocationId'] ?? null, $context->auditContext(), $data['entryMode'] ?? null);
        } catch (PalletLocationConflict $conflict) {
            return OperationResult::conflict($this->pallets->one($conflict->current), $conflict->getMessage());
        }

        return OperationResult::accepted($this->pallets->one($stored));
    }
}
