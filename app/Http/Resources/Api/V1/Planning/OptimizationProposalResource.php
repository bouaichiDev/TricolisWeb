<?php

declare(strict_types=1);

namespace App\Http\Resources\Api\V1\Planning;

use App\Modules\Planning\Models\TourOptimizationProposal;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Une proposition d'ordre des arrêts : actuel contre proposé, avec les gains.
 *
 * @mixin TourOptimizationProposal
 */
class OptimizationProposalResource extends JsonResource
{
    /** @return array<string, mixed> */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'tourId' => $this->tour_id,
            'status' => $this->status,
            'provider' => $this->provider,
            'current' => ['sequence' => $this->current_sequence, ...$this->current_metrics],
            'proposed' => ['sequence' => $this->proposed_sequence, ...$this->proposed_metrics],
            'gains' => $this->gains,
            'lockedStopIds' => $this->locked_stop_ids,
            'expiresAt' => $this->expires_at?->toIso8601String(),
            'createdAt' => $this->created_at?->toIso8601String(),
            'acceptedAt' => $this->accepted_at?->toIso8601String(),
        ];
    }
}
