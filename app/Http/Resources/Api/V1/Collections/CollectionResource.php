<?php

declare(strict_types=1);

namespace App\Http\Resources\Api\V1\Collections;

use App\Modules\Collections\Models\CollectionDeclaration;
use App\Modules\Collections\Models\OrderServiceCollection;
use App\Modules\Collections\Services\CollectionTotals;
use App\Modules\Collections\Services\PossibleDuplicates;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Un encaissement attendu et ses montants : `remaining` ne descend jamais sous zéro, `settled` ne dit vrai que si le
 * **validé** couvre l'attendu ; un déclaré reste provisoire. Signaux : `pendingReview` (une déclaration à trancher),
 * `gap` (issue du service connue, validé sous l'attendu), `possibleDuplicate` (`PossibleDuplicates`).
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
        $flagged = PossibleDuplicates::among($this->declarations);
        $service = $this->orderService;
        $status = $service?->status?->value ?? $service?->status;
        $tour = $service?->relationLoaded('tourStopServices') ? $service->tourStopServices->first()?->tourStop?->tour : null;

        return [
            'id' => $this->id,
            'orderServiceId' => $this->order_service_id,
            'orderService' => $service === null ? null : [
                'id' => $service->id, 'number' => $service->service_number, 'status' => $status,
                'orderId' => $service->order_id, 'orderNumber' => $service->order?->order_number,
                'customerId' => $service->order?->customer_id, 'customerName' => $service->order?->customer?->name,
            ],
            'tour' => $tour === null ? null : [
                'id' => $tour->id, 'number' => $tour->tour_number, 'date' => $tour->tour_date?->toDateString(),
                'driverId' => $tour->driver_id, 'driverName' => $tour->driver?->name, 'providerId' => $tour->provider_id, 'providerName' => $tour->provider?->name,
            ],
            'expectedAmount' => $totals->expected,
            'currencyCode' => $this->currency_code,
            'beneficiary' => $this->beneficiary,
            'reference' => $this->reference,
            'status' => $this->status,
            'totals' => [
                'expected' => $totals->expected, 'declared' => $totals->declared, 'validated' => $totals->validated,
                'rejected' => $totals->rejected, 'remaining' => $totals->remaining, 'settled' => $totals->settled,
            ],
            'flags' => [
                'pendingReview' => bccomp($totals->declared, '0', 2) > 0,
                'gap' => in_array($status, (array) config('collections.gap_service_statuses'), true) && bccomp($totals->validated, $totals->expected, 2) < 0,
                'possibleDuplicate' => $flagged !== [],
            ],
            'declarations' => $this->declarations->map(static fn (CollectionDeclaration $declaration) => (new CollectionDeclarationResource($declaration))
                ->flagged(isset($flagged[$declaration->id])))->values(),
            'createdBy' => $this->created_by,
            'createdAt' => $this->created_at?->toIso8601String(),
            'updatedAt' => $this->updated_at?->toIso8601String(),
        ];
    }
}
