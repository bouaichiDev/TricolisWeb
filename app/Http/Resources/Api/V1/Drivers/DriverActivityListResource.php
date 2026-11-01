<?php

declare(strict_types=1);

namespace App\Http\Resources\Api\V1\Drivers;

use App\Modules\Drivers\Models\DriverActivity;
use Illuminate\Http\Request;

/**
 * Une ligne de l'écran des temps : l'activité, plus le chauffeur, son fournisseur
 * et le numéro de tournée (chargés par `DriverActivityListQuery`).
 *
 * @mixin DriverActivity
 */
class DriverActivityListResource extends DriverActivityResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        /** @var DriverActivity $activity */
        $activity = $this->resource;

        return [
            ...parent::toArray($request),
            'driverName' => $activity->driver?->name,
            'driverCode' => $activity->driver?->code,
            'providerId' => $activity->driver?->provider_id,
            'providerName' => $activity->driver?->provider?->name,
            'tourNumber' => $activity->tour?->tour_number,
        ];
    }
}
