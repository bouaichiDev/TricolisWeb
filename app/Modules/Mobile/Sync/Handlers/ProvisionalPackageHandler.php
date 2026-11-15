<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync\Handlers;

use App\Modules\Mobile\Actions\LinkMobileMedia;
use App\Modules\Mobile\Services\CurrentMobileContext;
use App\Modules\Mobile\Sync\DepotLocations;
use App\Modules\Mobile\Sync\OperationHandler;
use App\Modules\Mobile\Sync\OperationResult;
use App\Modules\Receptions\Actions\RecordProvisionalPackage;
use App\Modules\Receptions\Models\ProvisionalPackage;
use App\Modules\Receptions\Models\Reception;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

/**
 * `package.provisional.create` : un colis physique sans fiche enregistré au dépôt (objectif 3), hors ligne compris
 * (identifiant de l'appareil, identification Tricolis connue tout de suite). Droit `packages.create_exceptional`.
 * Réception facultative (du dépôt, son client en découle), emplacement facultatif (du dépôt, où l'on range), photos.
 * Il attend son rapprochement au back-office ; il n'est pas un colis et n'entre dans aucune livraison.
 */
final readonly class ProvisionalPackageHandler implements OperationHandler
{
    public const string PERMISSION = 'packages.create_exceptional';

    public function __construct(private RecordProvisionalPackage $record, private LinkMobileMedia $media) {}

    public function type(): string
    {
        return 'package.provisional.create';
    }

    public function apply(array $operation, CurrentMobileContext $context): OperationResult
    {
        if (! $context->can(self::PERMISSION)) {
            throw new AccessDeniedHttpException('Vous n’avez pas le droit de créer un colis.');
        }
        $data = Validator::make((array) ($operation['payload'] ?? []), [
            'provisionalId' => ['required', 'string', 'ulid'], 'depotId' => ['required', 'string', 'ulid'], 'receptionId' => ['nullable', 'string', 'ulid'],
            'externalCode' => ['nullable', 'string', 'max:128'], 'description' => ['nullable', 'string', 'max:255'], 'packageTypeId' => ['nullable', 'string', 'ulid'],
            'weight' => ['nullable', 'numeric', 'min:0', 'max:100000'], 'length' => ['nullable', 'numeric', 'min:0'], 'width' => ['nullable', 'numeric', 'min:0'], 'height' => ['nullable', 'numeric', 'min:0'],
            'condition' => ['required', 'string', 'in:intact,damaged'], 'reason' => ['required', 'string', 'max:1000'], 'locationId' => ['nullable', 'string', 'ulid'],
            'photoSha256s' => ['array', 'max:5'], 'photoSha256s.*' => ['string', 'size:64'],
        ])->validate();
        if (! in_array($data['depotId'], $context->depotIds(), true)) {
            throw new NotFoundHttpException('Dépôt introuvable.');
        }
        $reception = isset($data['receptionId']) ? Reception::where('organization_id', $context->organizationId())->where('depot_id', $data['depotId'])->whereKey($data['receptionId'])->first()
            ?? throw new NotFoundHttpException('Réception introuvable dans ce dépôt.') : null;
        $location = isset($data['locationId']) ? DepotLocations::storable($data['depotId'], $data['locationId'], null) : null;
        $audit = $context->auditContext();

        $provisional = DB::transaction(function () use ($data, $reception, $location, $audit): ProvisionalPackage {
            $provisional = $this->record->execute(mb_strtoupper($data['provisionalId']), $data['depotId'], [
                'reception_id' => $reception?->id, 'customer_id' => $reception?->customer_id, 'external_code' => $data['externalCode'] ?? null,
                'description' => $data['description'] ?? null, 'package_type_id' => $data['packageTypeId'] ?? null, 'weight' => $data['weight'] ?? null,
                'length' => $data['length'] ?? null, 'width' => $data['width'] ?? null, 'height' => $data['height'] ?? null,
                'condition' => $data['condition'], 'reason' => $data['reason'], 'stock_location_id' => $location?->id,
            ], $audit);
            foreach ($data['photoSha256s'] ?? [] as $sha) {
                $this->media->execute($provisional, $sha, 'provisional_package_photo', 'provisional_package.photo_linked', $audit);
            }

            return $provisional;
        });

        return OperationResult::accepted(['id' => $provisional->id, 'barcode' => $provisional->barcode, 'status' => $provisional->status, 'locationCode' => $location?->location_code]);
    }
}
