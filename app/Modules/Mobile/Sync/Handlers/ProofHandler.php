<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync\Handlers;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Mobile\Actions\LinkMobileMedia;
use App\Modules\Mobile\Services\CurrentMobileContext;
use App\Modules\Mobile\Sync\ApplyOperations;
use App\Modules\Mobile\Sync\OperationHandler;
use App\Modules\Mobile\Sync\OperationResult;
use App\Modules\Mobile\Sync\TourLines;
use App\Modules\Orders\Models\OrderService;
use App\Modules\ProofOfDelivery\Actions\CreateProofOfDeliveryAction;
use App\Modules\ProofOfDelivery\DTOs\CreateProofOfDeliveryData;
use App\Modules\ProofOfDelivery\Models\ProofOfDelivery;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\ValidationException;

/**
 * `tour.stop.proof` : la preuve de livraison d'un service à son arrêt atteint.
 * Nom du destinataire ; signature tactile (média PNG envoyé avant, du seul
 * chauffeur) **ou** motif d'absence de signature ; signataire informé exigé
 * avec une signature ; photos ; date et heure de l'appareil (plausibles).
 * Une seule preuve par service et par arrêt, par `CreateProofOfDeliveryAction`
 * existante. Les médias sont rattachés à l'arrêt. Audit
 * `proof_of_delivery.recorded` (information du signataire, motif, photos).
 */
final readonly class ProofHandler implements OperationHandler
{
    public function __construct(private TourLines $lines, private LinkMobileMedia $media, private CreateProofOfDeliveryAction $proofs, private WriteAuditLog $audit) {}

    public function type(): string
    {
        return 'tour.stop.proof';
    }

    public function apply(array $operation, CurrentMobileContext $context): OperationResult
    {
        $data = Validator::make((array) ($operation['payload'] ?? []), [
            'tourId' => ['required', 'string', 'ulid'], 'orderServiceId' => ['required', 'string', 'ulid'],
            'recipientName' => ['required', 'string', 'max:120'],
            'signatureSha256' => ['nullable', 'required_without:noSignatureReason', 'string', 'size:64'],
            'noSignatureReason' => ['nullable', 'required_without:signatureSha256', 'string', 'max:500'],
            'signerInformed' => ['required', 'boolean'],
            'photoSha256s' => ['array', 'max:5'], 'photoSha256s.*' => ['string', 'size:64'],
            'remark' => ['nullable', 'string', 'max:500'],
        ])->validate();
        if (isset($data['signatureSha256']) && ! $data['signerInformed']) {
            throw ValidationException::withMessages(['signerInformed' => ['Le signataire doit être informé avant de signer.']]);
        }

        $tour = $this->lines->driverTour($context, $data['tourId'], $operation);
        $stop = $this->lines->reachedStop($tour, $data['orderServiceId']);
        $service = OrderService::findOrFail($data['orderServiceId']);
        $at = ApplyOperations::deviceTime($operation['occurredAtDevice'] ?? null) ?? now();
        $audit = $context->auditContext();

        $proof = DB::transaction(function () use ($data, $stop, $service, $at, $audit): ProofOfDelivery {
            if (ProofOfDelivery::where('tour_stop_id', $stop->id)->where('order_service_id', $service->id)->lockForUpdate()->exists()) {
                throw ValidationException::withMessages(['orderServiceId' => ['Une preuve existe déjà pour ce service à cet arrêt.']]);
            }
            $signature = isset($data['signatureSha256'])
                ? $this->media->execute($stop, $data['signatureSha256'], 'proof_signature', 'tour_stop.proof_media_linked', $audit) : null;
            $photos = collect($data['photoSha256s'] ?? [])->map(fn (string $sha) => $this->media->execute($stop, $sha, 'proof_photo', 'tour_stop.proof_media_linked', $audit));

            $proof = $this->proofs->execute(new CreateProofOfDeliveryData(
                orderId: $service->order_id, recipientName: $data['recipientName'], deliveredAt: $at->utc()->toDateTimeString(),
                orderServiceId: $service->id, tourStopId: $stop->id, signatureDocumentId: $signature?->id,
                photoDocumentId: $photos->first()?->id, remark: $data['remark'] ?? null,
            ), $audit);
            $this->audit->execute($audit->organizationId, $audit->user, 'proof_of_delivery.recorded', $proof, null, [
                'signerInformed' => (bool) $data['signerInformed'], 'noSignatureReason' => $data['noSignatureReason'] ?? null,
                'photos' => $photos->count(), 'photoDocumentIds' => $photos->pluck('id')->all(),
            ], null, $audit->ipAddress);

            return $proof;
        });

        return OperationResult::accepted(['id' => $proof->id, 'orderServiceId' => $service->id, 'stopId' => $stop->id, 'deliveredAt' => $proof->delivered_at?->toIso8601String()]);
    }
}
