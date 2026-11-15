<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync\Handlers;

use App\Modules\Claims\Actions\CreateClaimAction;
use App\Modules\Claims\DTOs\CreateClaimData;
use App\Modules\Claims\Models\Claim;
use App\Modules\Mobile\Actions\LinkMobileMedia;
use App\Modules\Mobile\Services\CurrentMobileContext;
use App\Modules\Mobile\Sync\DepotStock;
use App\Modules\Mobile\Sync\OperationHandler;
use App\Modules\Mobile\Sync\OperationResult;
use App\Modules\Packages\Models\Package;
use App\Modules\Receptions\Models\ReceptionPackage;
use App\Modules\Statuses\Services\DefaultStatuses;
use App\Shared\Database\MorphMap;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

/**
 * `depot.claim.create` : une réclamation ouverte au dépôt sur un colis (AppIndoor D3), par l'Action
 * existante. Le colis doit être connu du dépôt : présent, ou lié à une de ses réceptions (un colis
 * refusé ou manquant compris). Client et commande se déduisent du colis ; aucune tournée. Types : ceux
 * du chauffeur (`mobile.driver.claim_types`). Droit `claims.create`. Une réclamation identique encore
 * ouverte (même auteur, colis, type, description) n'est pas doublée. Photos rattachées.
 */
final readonly class DepotClaimHandler implements OperationHandler
{
    public const string PERMISSION = 'claims.create';

    public function __construct(private DepotStock $stock, private CreateClaimAction $claims, private LinkMobileMedia $media, private DefaultStatuses $defaults) {}

    public function type(): string
    {
        return 'depot.claim.create';
    }

    public function apply(array $operation, CurrentMobileContext $context): OperationResult
    {
        if (! $context->can(self::PERMISSION)) {
            throw new AccessDeniedHttpException('Vous n’avez pas le droit d’ouvrir une réclamation.');
        }

        $types = (array) config('mobile.driver.claim_types');
        $data = Validator::make((array) ($operation['payload'] ?? []), [
            'depotId' => ['required', 'string', 'ulid'], 'packageId' => ['required', 'string', 'ulid'],
            'claimType' => ['required', 'string', 'in:'.implode(',', array_keys($types))], 'description' => ['required', 'string', 'min:3', 'max:2000'],
            'photoSha256s' => ['array', 'max:5'], 'photoSha256s.*' => ['string', 'size:64'],
        ])->validate();

        if (! in_array($data['depotId'], $context->depotIds(), true)) {
            throw new NotFoundHttpException('Dépôt introuvable.');
        }

        $package = $this->package($context->organizationId(), $data['depotId'], $data['packageId']);
        if ($this->defaults->chosen(MorphMap::CLAIM) === null && DefaultStatuses::columnDefault('claims') === null) {
            throw ValidationException::withMessages(['claimType' => ['Aucun statut de réclamation n’est configuré : prévenez le back-office.']]);
        }
        $title = Str::limit($types[$data['claimType']].' — colis '.$package->barcode, 250);
        $audit = $context->auditContext();

        $claim = DB::transaction(function () use ($package, $data, $title, $audit): Claim {
            $existing = Claim::where('order_id', $package->order_id)->where('claim_type', $data['claimType'])->where('title', $title)
                ->where('description', $data['description'])->where('created_by', $audit->user?->id)->whereNull('closed_at')->lockForUpdate()->first();
            $claim = $existing ?? $this->claims->execute(new CreateClaimData(
                customerId: (string) $package->order?->customer_id, title: $title, claimType: $data['claimType'],
                orderId: $package->order_id, description: $data['description'],
            ), $audit, now()->toDateTimeString());
            foreach ($data['photoSha256s'] ?? [] as $sha) {
                $this->media->execute($claim, $sha, 'claim_photo', 'claim.photo_linked', $audit);
            }

            return $claim;
        });

        return OperationResult::accepted(['id' => $claim->id, 'title' => $claim->title, 'status' => $claim->status, 'packageId' => $package->id]);
    }

    /** Le colis connu du dépôt : présent, ou lié à une réception du dépôt (refusé, manquant). */
    private function package(string $organizationId, string $depotId, string $packageId): Package
    {
        $present = $this->stock->atDepot($organizationId, $depotId)->whereKey($packageId)->exists();
        $linked = $present || ReceptionPackage::where('package_id', $packageId)
            ->whereHas('reception', static fn ($reception) => $reception->where('organization_id', $organizationId)->where('depot_id', $depotId))->exists();

        return $linked ? Package::with('order:id,customer_id')->findOrFail($packageId) : throw new NotFoundHttpException('Colis introuvable dans ce dépôt.');
    }
}
