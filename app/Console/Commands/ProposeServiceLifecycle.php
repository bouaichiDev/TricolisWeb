<?php

declare(strict_types=1);

namespace App\Console\Commands;

use App\Modules\Statuses\Services\ServiceLifecycle;
use Illuminate\Console\Command;

/**
 * Montre, puis applique sur demande (`--apply`), le cycle de vie validé des
 * services exécutés par le chauffeur : transitions entre codes existants du
 * référentiel `order_service` et issues à motif exigé. Ensuite, c'est l'écran
 * des statuts qui fait foi : l'application ne lit que la base.
 */
class ProposeServiceLifecycle extends Command
{
    protected $signature = 'tricolis:service-lifecycle {--apply : Créer ce qui manque (après validation)}';

    protected $description = 'Montre, puis crée sur demande, le cycle de vie des services du chauffeur';

    public function handle(ServiceLifecycle $lifecycle): int
    {
        $plan = $lifecycle->plan();

        if ($plan['unknown'] !== []) {
            $this->error('Codes absents du référentiel order_service : '.implode(', ', $plan['unknown']).'. Rien n’a été créé.');

            return self::FAILURE;
        }

        foreach ($plan['transitions'] as $edge) {
            $this->line(sprintf('%s → %s : %s', $edge['from'], $edge['to'], $edge['exists'] ? 'déjà configurée' : 'à créer'));
        }
        foreach ($plan['reasons'] as $reason) {
            $this->line(sprintf('%s : motif %s', $reason['code'], $reason['required'] ? 'déjà exigé' : 'à exiger'));
        }

        if (! $this->option('apply')) {
            $this->info('Rien n’a été créé : relancez avec --apply une fois la proposition validée.');

            return self::SUCCESS;
        }

        $this->info($lifecycle->apply().' changement(s) appliqué(s).');

        return self::SUCCESS;
    }
}
