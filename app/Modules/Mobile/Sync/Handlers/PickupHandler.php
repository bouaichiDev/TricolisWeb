<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync\Handlers;

use App\Modules\DepotFlows\Actions\HandOverPickup;
use App\Modules\DepotFlows\Models\DepotPickup;
use App\Modules\Mobile\Services\CurrentMobileContext;
use App\Modules\Mobile\Sync\ApplyOperations;
use App\Modules\Mobile\Sync\OperationHandler;
use App\Modules\Mobile\Sync\OperationResult;
use App\Modules\Orders\Models\OrderService;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

/**
 * `depot.pickup.handover` : la remise au dépôt d'un service « retrait », saisie hors ligne (objectif 4). Bénéficiaire
 * nommé et son rôle, pièce réduite à son type et ses 4 derniers caractères, colis scannés, motif des manquants,
 * signature obligatoire, photos facultatives. Droit `depot_pickups.handover`, dépôt servi au compte, service d'un code
 * « retrait » d'une commande de ce dépôt.
 */
final readonly class PickupHandler implements OperationHandler
{
    public const string PERMISSION = 'depot_pickups.handover';

    public function __construct(private HandOverPickup $handOver) {}

    public function type(): string
    {
        return 'depot.pickup.handover';
    }

    public function apply(array $operation, CurrentMobileContext $context): OperationResult
    {
        if (! $context->can(self::PERMISSION)) {
            throw new AccessDeniedHttpException('Vous n’avez pas le droit de remettre un retrait.');
        }
        $data = Validator::make((array) ($operation['payload'] ?? []), [
            'pickupId' => ['required', 'string', 'ulid'], 'depotId' => ['required', 'string', 'ulid'], 'orderServiceId' => ['required', 'string', 'ulid'],
            'recipientName' => ['required', 'string', 'min:2', 'max:120'],
            'recipientRole' => ['required', 'string', Rule::in(array_keys((array) config('depot.pickup.recipient_roles')))],
            'identityType' => ['nullable', 'string', Rule::in(array_keys((array) config('depot.pickup.identity_types')))],
            // Jamais le numéro complet : 4 caractères au plus, lettres et chiffres.
            'identityLast4' => ['nullable', 'required_with:identityType', 'string', 'regex:/^[A-Za-z0-9]{1,4}$/'],
            'handed' => ['required', 'array', 'min:1', 'max:200'], 'handed.*' => ['string', 'ulid'],
            'missingReason' => ['nullable', 'string', 'max:500'],
            'signatureSha256' => ['required', 'string', 'size:64'],
            'photoSha256s' => ['array', 'max:5'], 'photoSha256s.*' => ['string', 'size:64'],
            'remark' => ['nullable', 'string', 'max:500'],
        ])->validate();
        if (! in_array($data['depotId'], $context->depotIds(), true)) {
            throw new NotFoundHttpException('Dépôt introuvable.');
        }
        $service = OrderService::whereKey($data['orderServiceId'])
            ->whereHas('service', static fn (Builder $service) => $service->whereIn('code', (array) config('depot.pickup.service_codes')))
            ->whereHas('order', static fn (Builder $order) => $order->where('organization_id', $context->organizationId())->where('depot_id', $data['depotId']))
            ->first() ?? throw new NotFoundHttpException('Retrait introuvable dans ce dépôt.');
        $existing = DepotPickup::find(mb_strtoupper($data['pickupId']));
        if ($existing !== null && $existing->order_service_id !== $service->id) {
            throw new NotFoundHttpException('Retrait introuvable dans ce dépôt.');
        }

        $result = $this->handOver->execute(mb_strtoupper($data['pickupId']), $data['depotId'], $service, $data,
            ApplyOperations::deviceTime($operation['occurredAtDevice'] ?? null) ?? now(), $context->auditContext());
        $pickup = $result['pickup'];

        return OperationResult::accepted([
            'id' => $pickup->id, 'orderServiceId' => $service->id, 'status' => $pickup->status, 'handed' => $pickup->handed_count,
            'missing' => $pickup->missing_count, 'proofId' => $pickup->proof_of_delivery_id, 'serviceClosed' => $result['serviceClosed'],
        ]);
    }
}
