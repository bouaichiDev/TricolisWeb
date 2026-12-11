<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync;

use App\Modules\Drivers\Models\DriverActivity;
use App\Modules\Drivers\Services\ActivityAnomaly;
use App\Modules\Organizations\Models\Organization;
use Illuminate\Database\Eloquent\Builder;

/**
 * Les activités du chauffeur servies à son appareil (`driverActivities`),
 * entières à chaque fois : celles commencées depuis le début de la veille
 * (fuseau de l'organisation), ou finies depuis (un service de nuit commencé
 * avant dit où comptent ses pauses), pour que le résumé d'hier et d'aujourd'hui
 * soit complet, plus toute activité encore ouverte, quel que soit son âge — une
 * fin de service oubliée reste visible pour être terminée.
 */
final readonly class DriverActivities
{
    public const int DAYS_BEFORE = 1;

    /**
     * @return list<array<string, mixed>>
     */
    public function snapshot(string $organizationId, string $driverId): array
    {
        $since = now(Organization::whereKey($organizationId)->value('timezone') ?? config('app.timezone'))
            ->subDays(self::DAYS_BEFORE)->startOfDay()->utc();

        return DriverActivity::with('organization:id,timezone')->where('organization_id', $organizationId)->where('driver_id', $driverId)
            ->where(static fn (Builder $query) => $query->whereNull('ended_at')->orWhere('started_at', '>=', $since)->orWhere('started_at_device', '>=', $since)->orWhere('ended_at', '>=', $since))
            ->orderBy('started_at')->get()
            ->map(static fn (DriverActivity $activity): array => self::row($activity))->values()->all();
    }

    /**
     * Une activité telle que l'appareil (et le back-office) la lit : heures de
     * l'appareil, de réception, et officielles avec leur source ; l'écart connu
     * de son horloge (secondes ajoutées à ses heures), s'il dépasse la tolérance ;
     * son anomalie, calculée à la lecture (`ActivityAnomaly`).
     *
     * @return array<string, mixed>
     */
    public static function row(DriverActivity $activity): array
    {
        return [
            'id' => $activity->id, 'activityId' => $activity->client_reference, 'type' => $activity->activity_type, 'tourId' => $activity->tour_id,
            'startedAtDevice' => $activity->started_at_device?->toIso8601String(), 'startedAt' => $activity->started_at->toIso8601String(),
            'endedAtDevice' => $activity->ended_at_device?->toIso8601String(), 'endedAt' => $activity->ended_at?->toIso8601String(),
            'officialStart' => $activity->officialStart()->toIso8601String(), 'officialEnd' => $activity->officialEnd()?->toIso8601String(),
            'timeSource' => $activity->timeSource(), 'clockOffsetSeconds' => $activity->clock_offset_seconds, 'durationMinutes' => $activity->durationMinutes(), 'source' => $activity->source,
            'corrected' => $activity->source === DriverActivity::SOURCE_BACKOFFICE, 'correctionReason' => $activity->correction_reason,
            'version' => $activity->version, 'anomaly' => ActivityAnomaly::of($activity),
        ];
    }
}
