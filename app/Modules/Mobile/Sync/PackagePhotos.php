<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync;

use App\Modules\Documents\Models\Document;
use App\Modules\Mobile\Sync\Handlers\PreparePhotoHandler;
use App\Modules\Orders\Models\OrderServicePackage;
use App\Modules\Receptions\Actions\AttachReceptionPhoto;
use App\Modules\Receptions\Models\ReceptionPackage;
use App\Shared\Database\MorphMap;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;

/**
 * Les photos d'un colis : celles de ses constats de réception et de ses
 * préparations, dans l'organisation. Jamais un autre document (preuve,
 * facture…) : seuls ces types, rattachés à ces lignes du colis.
 */
final class PackagePhotos
{
    /** @var list<string> */
    public const array TYPES = [AttachReceptionPhoto::DOCUMENT_TYPE, PreparePhotoHandler::DOCUMENT_TYPE];

    /**
     * @return Collection<int, Document>
     */
    public static function of(string $organizationId, string $packageId): Collection
    {
        return self::query($organizationId, $packageId)->orderBy('created_at')->orderBy('id')->get();
    }

    public static function find(string $organizationId, string $packageId, string $documentId): ?Document
    {
        return self::query($organizationId, $packageId)->whereKey($documentId)->first();
    }

    /**
     * @return Builder<Document>
     */
    private static function query(string $organizationId, string $packageId): Builder
    {
        return Document::where('organization_id', $organizationId)->whereIn('document_type', self::TYPES)
            ->whereHas('links', static fn (Builder $link) => $link->where(static fn (Builder $either) => $either
                ->where(static fn (Builder $reception) => $reception->where('entity_type', MorphMap::RECEPTION_PACKAGE)
                    ->whereIn('entity_id', ReceptionPackage::select('id')->where('package_id', $packageId)))
                ->orWhere(static fn (Builder $preparation) => $preparation->where('entity_type', MorphMap::ORDER_SERVICE_PACKAGE)
                    ->whereIn('entity_id', OrderServicePackage::select('id')->where('package_id', $packageId)))));
    }
}
