<?php

declare(strict_types=1);

namespace App\Modules\Drivers\Actions;

use App\Modules\Drivers\Models\Driver;
use App\Modules\Drivers\Models\DriverActivity;
use App\Modules\Drivers\Services\ActivityOverlaps;
use Carbon\CarbonInterface;
use Illuminate\Support\Facades\DB;

/**
 * Le chauffeur commence une activité (service, pause, attente), aux heures de
 * son appareil, éventuellement hors ligne. La clé client (`activityId`) fait
 * l'idempotence : un rejeu rend l'activité telle qu'enregistrée, sans rien
 * réécrire. Sinon, les règles de chevauchement (`ActivityOverlaps`) sont
 * revérifiées au moment de l'application, fiche du chauffeur verrouillée.
 *
 * Une activité ouverte qui gêne : refus. Une heure qui tombe dans une activité
 * close dit une horloge fausse, pas une erreur du chauffeur : l'activité est
 * gardée aux heures serveur (`device_time_discarded`), l'heure de l'appareil
 * restant pour mémoire — sauf si l'heure serveur y tombe aussi : refus, rien ne
 * permet de la placer. `$offset` : l'écart connu de l'horloge (`sentAtDevice`).
 */
final readonly class StartDriverActivity
{
    public function __construct(private ActivityOverlaps $overlaps) {}

    public function execute(Driver $driver, string $type, string $clientReference, ?string $tourId, ?CarbonInterface $at, ?int $offset = null): DriverActivity
    {
        return DB::transaction(function () use ($driver, $type, $clientReference, $tourId, $at, $offset): DriverActivity {
            $this->overlaps->lock($driver->id);
            $known = DriverActivity::where('driver_id', $driver->id)->where('client_reference', $clientReference)->first();
            if ($known !== null) {
                return $known;
            }

            $this->overlaps->assertNoneOpen($driver->id, $type);
            $activity = new DriverActivity([
                'organization_id' => $driver->organization_id, 'driver_id' => $driver->id, 'tour_id' => $tourId,
                'activity_type' => $type, 'client_reference' => $clientReference,
                'started_at_device' => $at?->copy()->utc(), 'started_at' => now(), 'clock_offset_seconds' => DriverActivity::significantOffset($offset),
            ]);
            if ($this->overlaps->closedAt($driver->id, $type, $activity->officialStart()) !== null) {
                $taken = $this->overlaps->closedAt($driver->id, $type, $activity->started_at);
                if ($taken !== null) {
                    throw ActivityOverlaps::serverTimeTaken($taken);
                }
                $activity->device_time_discarded = true;
            }
            $activity->save();

            return $activity;
        });
    }
}
