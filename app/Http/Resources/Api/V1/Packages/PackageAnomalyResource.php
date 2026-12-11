<?php

declare(strict_types=1);

namespace App\Http\Resources\Api\V1\Packages;

use App\Modules\Identity\Models\User;
use App\Modules\PackageAnomalies\Models\PackageAnomaly;
use App\Modules\PackageAnomalies\Services\AnomalyDepotFinding;
use App\Modules\PackageAnomalies\Services\AnomalySettings;
use App\Modules\PackageAnomalies\Support\AnomalyCodes;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Une anomalie dans la liste. Statut et type portent leur libellé : l'écran n'en écrit
 * aucun en dur.
 *
 * @mixin PackageAnomaly
 */
class PackageAnomalyResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        $package = $this->package;
        $person = static fn (?User $user): ?array => $user === null ? null : ['id' => $user->id, 'name' => $user->fullName()];

        return [
            'id' => $this->id,
            'status' => app(AnomalySettings::class)->status($this->status),
            'type' => ['code' => $this->anomaly_type, 'label' => AnomalyCodes::typeLabel($this->anomaly_type)],
            'source' => $this->source,
            'reason' => $this->reason,
            'openedAt' => $this->opened_at?->toIso8601String(),
            'openedBy' => $person($this->opener),
            'resolvedAt' => $this->resolved_at?->toIso8601String(),
            'resolvedBy' => $person($this->resolver),
            'resolution' => $this->resolution,
            'version' => $this->version,
            'foundAtDepot' => AnomalyDepotFinding::awaitsDecision($this->resource),
            'package' => $package === null ? null : [
                'id' => $package->id, 'barcode' => $package->barcode, 'reference' => $package->reference, 'description' => $package->description, 'status' => $package->status,
                'orderId' => $package->order_id, 'orderNumber' => $package->order?->order_number,
                'customer' => $package->order?->customer === null ? null : ['code' => $package->order->customer->code, 'name' => $package->order->customer->name],
            ],
            'tour' => $this->tour === null ? null : ['id' => $this->tour->id, 'tourNumber' => $this->tour->tour_number, 'tourDate' => $this->tour->tour_date?->toDateString()],
            'depot' => $this->depot === null ? null : ['id' => $this->depot->id, 'name' => $this->depot->name],
        ];
    }
}
