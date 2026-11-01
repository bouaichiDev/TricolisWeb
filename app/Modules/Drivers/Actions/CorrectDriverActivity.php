<?php

declare(strict_types=1);

namespace App\Modules\Drivers\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Drivers\Models\DriverActivity;
use App\Modules\Drivers\Services\ActivityOverlaps;
use App\Shared\Support\AuditContext;
use Carbon\CarbonInterface;
use Illuminate\Support\Facades\DB;

/**
 * Le back-office corrige les heures d'une activité du chauffeur (oubli de fin
 * de pause, téléphone à l'heure fausse…), avec un motif. Les heures corrigées
 * s'écrivent sur les colonnes serveur et font foi (`source` = back-office) ;
 * celles de l'appareil restent, pour mémoire. La période corrigée est ordonnée,
 * pas à venir, et ne recouvre aucune autre activité qui la gêne (`ActivityOverlaps`). Audit
 * `driver_activity.corrected` : heures officielles avant et après.
 */
final readonly class CorrectDriverActivity
{
    public function __construct(private ActivityOverlaps $overlaps, private WriteAuditLog $audit) {}

    public function execute(DriverActivity $activity, CarbonInterface $start, ?CarbonInterface $end, string $reason, AuditContext $context): DriverActivity
    {
        $this->overlaps->assertPeriod($start, $end);

        return DB::transaction(function () use ($activity, $start, $end, $reason, $context): DriverActivity {
            $this->overlaps->lock($activity->driver_id);
            $activity = DriverActivity::whereKey($activity->id)->lockForUpdate()->firstOrFail();
            $this->overlaps->assertFree($activity->driver_id, $activity->activity_type, $start, $end, $activity->id);
            $before = self::official($activity);

            $activity->forceFill([
                'started_at' => $start->copy()->utc(), 'ended_at' => $end?->copy()->utc(), 'source' => DriverActivity::SOURCE_BACKOFFICE,
                'corrected_by' => $context->user?->id, 'corrected_at' => now(), 'correction_reason' => $reason, 'version' => $activity->version + 1,
            ])->save();
            $this->audit->execute($context->organizationId, $context->user, 'driver_activity.corrected', $activity,
                $before, [...self::official($activity), 'reason' => $reason], null, $context->ipAddress);

            return $activity;
        });
    }

    /**
     * @return array<string, mixed>
     */
    private static function official(DriverActivity $activity): array
    {
        return [
            'officialStart' => $activity->officialStart()->toIso8601String(), 'officialEnd' => $activity->officialEnd()?->toIso8601String(),
            'source' => $activity->source, 'timeSource' => $activity->timeSource(),
        ];
    }
}
