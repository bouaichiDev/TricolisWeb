<?php

declare(strict_types=1);

namespace App\Http\Resources\Api\V1\Receptions;

use App\Modules\Receptions\Models\ExceptionalCreation;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Une création exceptionnelle, pour l'historique de la réception : quoi, le
 * motif, qui et quand, le transport entrant (réception) ou le colis (code,
 * commande), et le colis inconnu signalé qu'elle a résolu.
 *
 * @mixin ExceptionalCreation
 */
class ExceptionalCreationResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        $creator = $this->creator;

        return [
            'id' => $this->id,
            'kind' => $this->kind->value,
            'kindLabel' => $this->kind->label(),
            'receptionId' => $this->reception_id,
            'subjectType' => $this->subject_type,
            'subjectId' => $this->subject_id,
            'reason' => $this->reason,
            'incomingTransport' => $this->incoming_transport,
            'barcode' => $this->details['barcode'] ?? null,
            'orderNumber' => $this->details['orderNumber'] ?? null,
            'receptionExceptionId' => $this->reception_exception_id,
            'createdAt' => $this->created_at?->toIso8601String(),
            'createdBy' => $creator === null ? null : trim($creator->first_name.' '.$creator->last_name),
        ];
    }
}
