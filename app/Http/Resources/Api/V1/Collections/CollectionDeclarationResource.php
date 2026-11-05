<?php

declare(strict_types=1);

namespace App\Http\Resources\Api\V1\Collections;

use App\Modules\Collections\Models\CollectionDeclaration;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Une déclaration d'encaissement. `status` est le **code** (référentiel `collection_declaration`) ; les montants sont des
 * chaînes à deux décimales, jamais des flottants.
 *
 * @mixin CollectionDeclaration
 */
class CollectionDeclarationResource extends JsonResource
{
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
            'reference' => $this->reference,
            'status' => $this->status,
            'driverId' => $this->driver_id,
            'declaredBy' => $this->declared_by,
            'declaredAtDevice' => $this->declared_at_device?->toIso8601String(),
            'declaredAt' => $this->declared_at?->toIso8601String(),
            'operationId' => $this->operation_id,
            'validatedBy' => $this->validated_by,
            'validatedAt' => $this->validated_at?->toIso8601String(),
            'rejectionReason' => $this->rejection_reason,
            'createdAt' => $this->created_at?->toIso8601String(),
        ];
    }
}
