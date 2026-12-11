<?php

declare(strict_types=1);

namespace App\Modules\Drivers\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Drivers\Models\Driver;
use App\Modules\Drivers\Models\DriverActivity;
use App\Modules\Drivers\Services\ActivityOverlaps;
use App\Shared\Support\AuditContext;
use Carbon\CarbonInterface;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Le back-office crée une activité que le chauffeur n'a pas déclarée (pause ou
 * service oublié), avec un motif. Ses heures font foi (`source` = back-office),
 * sur les colonnes serveur ; aucune heure d'appareil. Mêmes règles que la
 * correction (`ActivityOverlaps`) : ordonnée, pas à venir, sans recouvrir une
 * activité qui la gêne. La clé client est générée. Audit `driver_activity.created`.
 */
final readonly class CreateDriverActivity
{
    public function __construct(private ActivityOverlaps $overlaps, private WriteAuditLog $audit) {}

    public function execute(Driver $driver, string $type, CarbonInterface $start, ?CarbonInterface $end, string $reason, AuditContext $context): DriverActivity
    {
        $this->overlaps->assertPeriod($start, $end);

        return DB::transaction(function () use ($driver, $type, $start, $end, $reason, $context): DriverActivity {
            $this->overlaps->lock($driver->id);
            $this->overlaps->assertFree($driver->id, $type, $start, $end);

            $activity = DriverActivity::create([
                'organization_id' => $driver->organization_id, 'driver_id' => $driver->id, 'activity_type' => $type, 'client_reference' => (string) Str::uuid(),
                'started_at' => $start->copy()->utc(), 'ended_at' => $end?->copy()->utc(), 'source' => DriverActivity::SOURCE_BACKOFFICE,
                'corrected_by' => $context->user?->id, 'corrected_at' => now(), 'correction_reason' => $reason,
            ]);
            $this->audit->execute($context->organizationId, $context->user, 'driver_activity.created', $activity, null, [
                'type' => $type, 'officialStart' => $activity->officialStart()->toIso8601String(), 'officialEnd' => $activity->officialEnd()?->toIso8601String(), 'reason' => $reason,
            ], null, $context->ipAddress);

            return $activity;
        });
    }
}
