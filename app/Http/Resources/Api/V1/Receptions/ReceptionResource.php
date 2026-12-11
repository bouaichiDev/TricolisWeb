<?php

declare(strict_types=1);

namespace App\Http\Resources\Api\V1\Receptions;

use App\Modules\Receptions\Models\Reception;
use App\Modules\Statuses\Services\StatusLabels;
use App\Shared\Database\MorphMap;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Une réception : numéro externe et libellé préfixé, client, dépôt, statut du
 * référentiel, compteurs du constat (quand ils sont chargés) et version.
 *
 * @mixin Reception
 */
class ReceptionResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'externalNumber' => $this->external_number,
            'displayNumber' => $this->displayNumber(),
            'status' => $this->status,
            'statusLabel' => app(StatusLabels::class)->label(MorphMap::RECEPTION, $this->status),
            'customer' => $this->whenLoaded('customer', fn (): array => ['id' => $this->customer->id, 'code' => $this->customer->code, 'name' => $this->customer->name]),
            'depot' => $this->whenLoaded('depot', fn (): array => ['id' => $this->depot->id, 'name' => $this->depot->name]),
            'expectedAt' => $this->expected_at?->toIso8601String(),
            'closedAt' => $this->closed_at?->toIso8601String(),
            'counts' => $this->when(isset($this->packages_total), fn (): array => [
                'total' => (int) $this->packages_total,
                'expected' => (int) $this->packages_expected,
                'received' => (int) $this->packages_received,
                'missing' => (int) $this->packages_missing,
                'damaged' => (int) $this->packages_damaged,
                'refused' => (int) $this->packages_refused,
            ]),
            'version' => $this->version,
        ];
    }
}
