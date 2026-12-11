<?php

declare(strict_types=1);

namespace Database\Seeders;

use App\Modules\Statuses\Models\Status;
use App\Modules\Statuses\Models\StatusTransition;
use App\Shared\Database\MorphMap;
use Illuminate\Database\Seeder;

/**
 * Référentiel des anomalies de colis. Comme `ReceptionStatusSeeder` : une ligne existante
 * n'est jamais réécrite, libellé et rang se règlent à l'écran.
 *
 * Le cycle : une anomalie s'enquête avant de se régulariser ; elle peut être retrouvée à tout
 * moment par un responsable ; le dépôt ne résout qu'une anomalie encore ouverte, et note son fait sur les autres
 * (`ReturnAnomalies`). Retrouvée ou régularisée, elle est définitive. L'attente d'approbation suit la demande de correction : ni l'approbation ni le
 * refus ne sont un clic sur l'anomalie, leurs transitions ne sont pas manuelles.
 */
class PackageAnomalyStatusSeeder extends Seeder
{
    /** @var array<string, array<string, bool>> rôle source => rôle cible => manuelle */
    private const array LIFECYCLE = [
        'open' => ['investigating' => true, 'found' => true],
        'investigating' => ['awaiting_approval' => true, 'regularized' => true, 'found' => true],
        'awaiting_approval' => ['regularized' => false, 'investigating' => false, 'found' => true],
    ];

    public function run(): void
    {
        $codes = (array) config('package_anomalies.statuses');
        $labels = (array) config('package_anomalies.status_labels');
        $rank = 0;

        foreach ($codes as $role => $code) {
            $rank++;
            Status::firstOrCreate(
                ['source' => MorphMap::PACKAGE_ANOMALY, 'code' => $code],
                ['status' => $rank, 'label' => $labels[$role], 'position' => $rank * 10],
            );
        }

        $statuses = Status::where('source', MorphMap::PACKAGE_ANOMALY)->get()->keyBy('code');

        foreach (self::LIFECYCLE as $from => $targets) {
            foreach ($targets as $to => $manual) {
                StatusTransition::firstOrCreate(
                    ['from_status_id' => $statuses[$codes[$from]]->id, 'to_status_id' => $statuses[$codes[$to]]->id],
                    ['is_manual' => $manual],
                );
            }
        }
    }
}
