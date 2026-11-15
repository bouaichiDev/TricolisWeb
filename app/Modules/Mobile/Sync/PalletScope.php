<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync;

use App\Modules\Mobile\Services\CurrentMobileContext;
use App\Modules\Packages\Models\Package;
use App\Modules\Pallets\Models\Pallet;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

/**
 * Ce que vérifie toute opération sur une palette : le droit (`pallets.manage`), le dépôt servi au compte, la
 * palette de ce dépôt, le colis présent dans ce dépôt (par sa clé ou son code-barres). Hors périmètre, la palette
 * ou le colis « n'existe pas ».
 */
final readonly class PalletScope
{
    public const string PERMISSION = 'pallets.manage';

    public function __construct(private DepotStock $stock) {}

    /** Le dépôt de l'opération, après le droit. */
    public function depot(CurrentMobileContext $context, mixed $depotId): string
    {
        if (! $context->can(self::PERMISSION)) {
            throw new AccessDeniedHttpException('Vous n’avez pas le droit de gérer les palettes.');
        }
        if (! is_string($depotId) || ! in_array($depotId, $context->depotIds(), true)) {
            throw new NotFoundHttpException('Dépôt introuvable.');
        }

        return $depotId;
    }

    public function pallet(CurrentMobileContext $context, string $depotId, string $palletId): Pallet
    {
        return Pallet::where('organization_id', $context->organizationId())->where('depot_id', $depotId)->whereKey($palletId)->first()
            ?? throw new NotFoundHttpException('Palette introuvable dans ce dépôt.');
    }

    public function package(CurrentMobileContext $context, string $depotId, ?string $packageId, ?string $barcode): Package
    {
        $found = $this->stock->atDepot($context->organizationId(), $depotId)
            ->when($packageId !== null, static fn ($query) => $query->whereKey($packageId), static fn ($query) => $query->where('barcode', trim((string) $barcode)))
            ->limit(2)->get();

        if ($found->count() > 1) {
            throw ValidationException::withMessages(['packageBarcode' => ['Plusieurs colis portent ce code dans le dépôt : choisissez-le dans la liste.']]);
        }

        return $found->first() ?? throw new NotFoundHttpException('Colis introuvable dans ce dépôt.');
    }
}
