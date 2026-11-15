<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync;

use App\Modules\DepotFlows\Models\DepotTransfer;
use App\Modules\DepotFlows\Models\DepotTransferPackage;
use App\Modules\DepotFlows\Queries\DepotTransferRows;
use App\Modules\Mobile\Services\CurrentMobileContext;
use App\Modules\Packages\Models\Package;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

/**
 * Ce que vérifie toute opération d'un transfert au départ : le droit `depot_transfers.manage`, le dépôt de départ servi
 * au compte, le transfert de ce dépôt, le colis par sa clé ou son code (référence ou code associé). Hors périmètre : « n'existe pas ».
 */
final readonly class TransferScope
{
    public const string PERMISSION = 'depot_transfers.manage';

    public function __construct(private DepotStock $stock) {}

    /**
     * @param  array<string, mixed>  $rules
     * @return array<string, mixed>
     */
    public function payload(array $operation, CurrentMobileContext $context, array $rules = []): array
    {
        if (! $context->can(self::PERMISSION)) {
            throw new AccessDeniedHttpException('Vous n’avez pas le droit de gérer les transferts.');
        }
        $data = Validator::make((array) ($operation['payload'] ?? []), ['transferId' => ['required', 'string', 'ulid'], 'depotId' => ['required', 'string', 'ulid'], ...$rules])->validate();
        if (! in_array($data['depotId'], $context->depotIds(), true)) {
            throw new NotFoundHttpException('Dépôt introuvable.');
        }

        return $data;
    }

    /** @param  array<string, mixed>  $data */
    public function transfer(CurrentMobileContext $context, array $data): DepotTransfer
    {
        return DepotTransfer::where('organization_id', $context->organizationId())->where('from_depot_id', $data['depotId'])->whereKey(mb_strtoupper((string) $data['transferId']))->first()
            ?? throw new NotFoundHttpException('Transfert introuvable dans ce dépôt.');
    }

    /** Un colis du stock du départ, ou déjà dans ce transfert (un colis chargé reste désignable). @param  array<string, mixed>  $data */
    public function package(CurrentMobileContext $context, DepotTransfer $transfer, array $data): Package
    {
        $inTransfer = DepotTransferPackage::where('depot_transfer_id', $transfer->id)->select('package_id');
        $query = Package::query()->where(fn ($scope) => $scope->whereIn('id', $this->stock->atDepot($context->organizationId(), $transfer->from_depot_id)->select('id'))->orWhereIn('id', $inTransfer))
            ->when(isset($data['packageId']), static fn ($q) => $q->whereKey($data['packageId']), static fn ($q) => $q->withCode((string) ($data['packageBarcode'] ?? '')));
        $found = $query->limit(2)->get();
        if ($found->count() > 1) {
            throw ValidationException::withMessages(['packageBarcode' => ['Plusieurs colis portent ce code : choisissez-le dans la liste.']]);
        }

        return $found->first() ?? throw new NotFoundHttpException('Colis introuvable dans ce dépôt.');
    }

    /** @return array<string, mixed> */
    public static function row(DepotTransfer $transfer, string $depotId): array
    {
        return DepotTransferRows::rows([$transfer->fresh(['fromDepot:id,name', 'toDepot:id,name', 'receptions:id,status']) ?? $transfer], $depotId)[0];
    }
}
