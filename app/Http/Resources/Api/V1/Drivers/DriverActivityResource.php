<?php

declare(strict_types=1);

namespace App\Http\Resources\Api\V1\Drivers;

use App\Modules\Drivers\Models\DriverActivity;
use App\Modules\Mobile\Sync\DriverActivities;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Une activité du chauffeur au back-office : la ligne servie à l'appareil
 * (heures de l'appareil, de réception, officielles et leur source), plus le
 * chauffeur, l'auteur de la correction et le jour de son début officiel au fuseau
 * de l'organisation (`day`).
 *
 * @mixin DriverActivity
 */
class DriverActivityResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        /** @var DriverActivity $activity */
        $activity = $this->resource;

        return [
            ...DriverActivities::row($activity),
            'driverId' => $activity->driver_id,
            'correctedBy' => $activity->corrected_by,
            'correctedAt' => $activity->corrected_at?->toIso8601String(),
            'day' => $activity->officialStart()->copy()->setTimezone($activity->organizationTimezone())->toDateString(),
        ];
    }
}
