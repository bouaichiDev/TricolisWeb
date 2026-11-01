<?php

declare(strict_types=1);

namespace App\Http\Resources\Api\V1\Packages;

use App\Http\Resources\Api\V1\Types\TypeItemResource;
use App\Modules\Packages\Models\Package;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin Package */
class PackageResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'orderId' => $this->order_id,
            'parentPackageId' => $this->parent_package_id,
            'packageTypeId' => $this->package_type_id,
            'groupingTypeId' => $this->grouping_type_id,
            // Colonne du diagramme, presente en base des la creation de la
            // table : l'omettre de la ressource la rendait invisible cote
            // client alors qu'elle est renseignee par le module Stock.
            'currentStockLocationId' => $this->current_stock_location_id,
            'barcode' => $this->barcode,
            'reference' => $this->reference,
            'description' => $this->description,
            'quantity' => $this->quantity,
            'weight' => $this->weight,
            'volume' => $this->volume,
            'length' => $this->length,
            'width' => $this->width,
            'height' => $this->height,
            'status' => $this->status,
            'packageType' => new TypeItemResource($this->whenLoaded('packageType')),
            'groupingType' => new TypeItemResource($this->whenLoaded('groupingType')),
            'lines' => $this->whenLoaded('packageOrderLines', fn () => $this->packageOrderLines->map(fn ($allocation): array => [
                'id' => $allocation->id,
                'orderLineId' => $allocation->order_line_id,
                'quantity' => $allocation->quantity,
            ])),
            // Sur le détail : le stock comptable n'en est pas changé, l'écran le dit à part.
            // Une anomalie ouverte, sinon la régularisation qui le retient encore hors du stock.
            'inAnomaly' => $this->when($this->relationLoaded('currentAnomaly'), fn (): bool => ($this->currentAnomaly ?? $this->regularizedHold) !== null),
            'anomaly' => $this->when($this->relationLoaded('currentAnomaly'), function (): ?array {
                $anomaly = $this->currentAnomaly ?? $this->regularizedHold;

                return $anomaly === null ? null : ['id' => $anomaly->id, 'type' => $anomaly->anomaly_type, 'status' => $anomaly->status];
            }),
            'createdAt' => $this->created_at,
            'updatedAt' => $this->updated_at,
        ];
    }
}
