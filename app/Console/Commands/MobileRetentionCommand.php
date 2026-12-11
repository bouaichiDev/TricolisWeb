<?php

declare(strict_types=1);

namespace App\Console\Commands;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Organizations\Models\Organization;
use App\Modules\Retention\Services\AuditPersonalRetention;
use App\Modules\Retention\Services\MobileJournalRetention;
use App\Modules\Retention\Services\RetentionPolicy;
use Illuminate\Console\Command;

/**
 * La rétention de la synchronisation mobile : `config/retention.php`, `docs/mobile/retention.md`.
 *
 * Organisation par organisation, par tranches. Interrompue, elle reprend d'elle-même au passage suivant. Chaque
 * organisation reçoit une entrée d'audit, des compteurs seulement ; `--dry-run` n'écrit rien du tout, pas même cette entrée.
 */
class MobileRetentionCommand extends Command
{
    public const string AUDIT_ACTION = 'mobile_retention.executed';

    protected $signature = 'tricolis:mobile-retention {--dry-run : Compte sans rien écrire} {--organization= : Limiter à cette organisation}';

    protected $description = 'Réduit puis supprime le journal des opérations mobiles et anonymise les champs personnels de l’audit';

    public function handle(RetentionPolicy $policy, MobileJournalRetention $journal, AuditPersonalRetention $personal, WriteAuditLog $audit): int
    {
        if (($problems = $policy->problems()) !== []) {
            array_map($this->error(...), $problems);

            return self::FAILURE;
        }
        $dryRun = (bool) $this->option('dry-run');
        $organizations = Organization::query()->when($this->option('organization'), static fn ($query, string $id) => $query->whereKey($id))->orderBy('id')->get(['id']);
        $lines = [];

        foreach ($organizations as $organization) {
            // Supprimer d'abord : une ligne qui va partir n'a pas à être réduite.
            $deleted = $journal->delete($organization->id, $dryRun);
            $minimized = $journal->minimize($organization->id, $dryRun);
            $anonymized = $personal->run($organization->id, $dryRun);
            $counts = [
                'deleted' => $deleted['done'], 'minimized' => $minimized['done'], 'anonymized' => $anonymized['done'],
                'protected' => $deleted['protected'] + $minimized['protected'] + $anonymized['protected'],
            ];
            if (! $dryRun) {
                $audit->execute($organization->id, null, self::AUDIT_ACTION, $organization, null, $counts);
            }
            $lines[] = [$organization->id, ...array_values($counts)];
        }

        $this->info($dryRun ? 'Simulation : rien n’a été écrit.' : 'Rétention appliquée.');
        $this->table(['Organisation', 'Supprimées', 'Réduites', 'Anonymisées', 'Protégées'], $lines);

        return self::SUCCESS;
    }
}
