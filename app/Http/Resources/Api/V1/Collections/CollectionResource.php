<?php

declare(strict_types=1);

namespace App\Http\Resources\Api\V1\Collections;

use App\Modules\Collections\Models\OrderServiceCollection;
use App\Modules\Collections\Services\CollectionTotals;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Un encaissement attendu et ses montants : `remaining` ne descend jamais sous zéro, `settled` ne dit vrai que si le
 * **validé** couvre l'attendu. Les déclarations suivent, chargées avec lui.
 *
 * @mixin OrderServiceCollection
 */
class CollectionResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        $totals = CollectionTotals::of($this->resource);

        return [
            'id' => $this->id,
            'orderServiceId' => $this->order_service_id,
            'orderService' => $this->whenLoaded('orderService', fn (): ?array => $this->orderService === null ? null : [
                'id' => $this->orderService->id, 'number' => $this->orderService->service_number,
                'orderId' => $this->orderService->order_id, 'orderNumber' => $this->orderService->order?->order_number,
            ]),
            'expectedAmount' => $totals->expected,
            'currencyCode' => $this->currency_code,
            'beneficiary' => $this->beneficiary,
            'reference' => $this->reference,
            'status' => $this->status,
            'totals' => ['expected' => $totals->expected, 'declared' => $totals->declared, 'validated' => $totals->validated, 'remaining' => $totals->remaining, 'settled' => $totals->settled],
            'declarations' => CollectionDeclarationResource::collection($this->declarations),
            'createdBy' => $this->created_by,
            'createdAt' => $this->created_at?->toIso8601String(),
            'updatedAt' => $this->updated_at?->toIso8601String(),
        ];
    }
}
