<?php

declare(strict_types=1);

namespace App\Http\Resources\Api\V1\Collections;

use App\Modules\Collections\Models\CollectionDeclaration;
use App\Modules\Collections\Services\CollectionMethods;
use App\Modules\Collections\Services\PossibleDuplicates;
use App\Modules\Documents\Models\Document;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Une déclaration d'encaissement. `status` est le **code** (référentiel `collection_declaration`) ; les montants sont des
 * chaînes à deux décimales, jamais des flottants. Heure de l'appareil et heure du serveur côte à côte ; les justificatifs
 * se téléchargent par la déclaration (`collections.view`), pas par le module Documents.
 *
 * @mixin CollectionDeclaration
 */
class CollectionDeclarationResource extends JsonResource
{
    /** Signal calculé par l'encaissement parent, sans requête ; sinon relu parmi les déclarations sœurs. */
    public ?bool $possibleDuplicate = null;

    public function flagged(bool $possibleDuplicate): static
    {
        $this->possibleDuplicate = $possibleDuplicate;

        return $this;
    }

    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'collectionId' => $this->order_service_collection_id,
            'amount' => (string) $this->amount,
            'currencyCode' => $this->currency_code,
            'method' => $this->method,
            'methodLabel' => CollectionMethods::label($this->method),
            'reference' => $this->reference,
            'status' => $this->status,
            'driverId' => $this->driver_id,
            'driverName' => $this->driver?->name,
            'declaredBy' => $this->declared_by,
            'declaredByName' => $this->declarer?->fullName(),
            'declaredAtDevice' => $this->declared_at_device?->toIso8601String(),
            'declaredAt' => $this->declared_at?->toIso8601String(),
            'operationId' => $this->operation_id,
            'validatedBy' => $this->validated_by,
            'validatedByName' => $this->validator?->fullName(),
            'validatedAt' => $this->validated_at?->toIso8601String(),
            'rejectedBy' => $this->rejected_by,
            'rejectedByName' => $this->rejecter?->fullName(),
            'rejectedAt' => $this->rejected_at?->toIso8601String(),
            'rejectionReason' => $this->rejection_reason,
            'possibleDuplicate' => $this->possibleDuplicate ?? isset(PossibleDuplicates::among($this->collection->declarations)[$this->id]),
            'documents' => $this->documents->map(fn (Document $document): array => [
                'id' => $document->id, 'fileName' => $document->file_name, 'mimeType' => $document->mime_type, 'size' => $document->size,
                'documentType' => $document->document_type, 'url' => "/api/v1/collection-declarations/{$this->id}/documents/{$document->id}",
            ])->values()->all(),
            'createdAt' => $this->created_at?->toIso8601String(),
        ];
    }
}
