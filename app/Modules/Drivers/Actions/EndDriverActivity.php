<?php

declare(strict_types=1);

namespace App\Modules\Drivers\Actions;

use App\Modules\Drivers\Models\DriverActivity;
use App\Modules\Drivers\Services\ActivityOverlaps;
use Carbon\CarbonInterface;
use Illuminate\Support\Facades\DB;

/**
 * Le chauffeur termine une activité. La première fin fait foi : une activité
 * déjà terminée (rejeu, double appui) ne change pas. Une fin d'appareil
 * antérieure au début est gardée telle quelle — l'horloge de l'appareil est
 * alors écartée et les heures serveur font foi (`DriverActivity::timeSource`)
 * — plutôt que refusée : une fin perdue laisserait l'activité ouverte.
 *
 * L'écart d'horloge connu à la fin (`$offset`) remplace celui du début s'il
 * dépasse la tolérance. S'il diffère du précédent de plus que la tolérance,
 * l'horloge a changé pendant l'activité : aucune correction n'est juste pour
 * les deux bornes, les heures serveur font foi.
 */
final readonly class EndDriverActivity
{
    public function __construct(private ActivityOverlaps $overlaps) {}

    public function execute(DriverActivity $activity, ?CarbonInterface $at, ?int $offset = null): DriverActivity
    {
        return DB::transaction(function () use ($activity, $at, $offset): DriverActivity {
            $this->overlaps->lock($activity->driver_id);
            $activity = DriverActivity::whereKey($activity->id)->lockForUpdate()->firstOrFail();
            if (! $activity->isOpen()) {
                return $activity;
            }

            $known = $activity->clock_offset_seconds;
            $changed = $known !== null && $offset !== null && DriverActivity::significantOffset($known - $offset) !== null;
            $activity->forceFill([
                'ended_at_device' => $at?->copy()->utc(), 'ended_at' => now(), 'version' => $activity->version + 1,
                'clock_offset_seconds' => DriverActivity::significantOffset($offset) ?? $known,
                'device_time_discarded' => $activity->device_time_discarded || $changed,
            ])->save();

            return $activity;
        });
    }
}
