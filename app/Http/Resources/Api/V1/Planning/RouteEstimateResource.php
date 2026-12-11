<?php

declare(strict_types=1);

namespace App\Http\Resources\Api\V1\Planning;

use App\Modules\Planning\Models\TourRouteEstimate;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * L'estimé d'horaire d'une tournée pour le back-office.
 *
 * Champs listés un à un : aucune clé, aucune URL fournisseur, aucune réponse brute
 * ne peut passer. Sans estimé : valeurs `null`, `stale: true`, recalcul en file.
 *
 * @property-read array{tourId: string, estimate: ?TourRouteEstimate, stale: bool, queued: bool} $resource
 */
class RouteEstimateResource extends JsonResource
{
    /** @return array<string, mixed> */
    public function toArray(Request $request): array
    {
        /** @var TourRouteEstimate|null $estimate */
        $estimate = $this->resource['estimate'];
        $endpoints = $estimate?->endpoints ?? [];

        return [
            'tourId' => $this->resource['tourId'],
            'provider' => $estimate?->provider,
            'computedAt' => $estimate?->computed_at?->toIso8601String(),
            'expiresAt' => $estimate?->expires_at?->toIso8601String(),
            'stale' => $this->resource['stale'],
            'queued' => $this->resource['queued'],
            'complete' => $estimate?->complete ?? false,
            'summary' => $estimate?->summary,
            'start' => $endpoints['start'] ?? null,
            'end' => $endpoints['end'] ?? null,
            'stops' => $estimate?->stops ?? [],
            'breaks' => $estimate?->breaks ?? [],
            'alerts' => $estimate?->alerts ?? [],
            'geometry' => $estimate?->geometry ?? [],
        ];
    }
}
