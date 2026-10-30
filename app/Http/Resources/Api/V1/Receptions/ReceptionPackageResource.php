<?php

declare(strict_types=1);

namespace App\Http\Resources\Api\V1\Receptions;

use App\Modules\Receptions\Models\ReceptionPackage;
use App\Modules\Statuses\Services\StatusLabels;
use App\Shared\Database\MorphMap;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Un colis attendu et son constat : code-barres, référence, présence, état,
 * auteur, version — de quoi scanner et arbitrer un conflit.
 *
 * @mixin ReceptionPackage
 */
class ReceptionPackageResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        $package = $this->package;

        return [
            'id' => $this->id,
            'packageId' => $this->package_id,
            'barcode' => $package?->barcode,
            'reference' => $package?->reference,
            'description' => $package?->description,
            'orderNumber' => $package?->order?->order_number,
            'presence' => $this->presence->value,
            'condition' => $this->condition->value,
            'status' => $this->status,
            'statusLabel' => app(StatusLabels::class)->label(MorphMap::RECEPTION_PACKAGE, $this->status),
            'comment' => $this->comment,
            'checkedAt' => $this->checked_at?->toIso8601String(),
            'checkedBy' => $this->checker === null ? null : trim($this->checker->first_name.' '.$this->checker->last_name),
            'version' => $this->version,
        ];
    }
}
