<?php

declare(strict_types=1);

namespace App\Console\Commands;

use App\Modules\Mobile\Services\MobileSyncReport;
use Illuminate\Console\Command;

/**
 * Le rapport d'exploitation de la synchronisation mobile (`MobileSyncReport`) :
 * lecture seule du journal, sans donnée sensible.
 */
class MobileSyncReportCommand extends Command
{
    protected $signature = 'tricolis:mobile-sync-report {--days=7 : Nombre de jours à couvrir, à partir de maintenant}';

    protected $description = 'Volumes, taux, délais et échecs par appareil de la synchronisation mobile';

    public function handle(MobileSyncReport $report): int
    {
        $days = (string) $this->option('days');
        if (! ctype_digit($days) || (int) $days < 1) {
            $this->error('--days attend un nombre de jours, à partir de 1.');

            return self::FAILURE;
        }

        $data = $report->build((int) $days);
        if ($data['total'] === 0) {
            $this->info("Aucune opération reçue sur les {$days} derniers jours.");

            return self::SUCCESS;
        }

        $this->info("{$data['total']} opérations reçues sur les {$days} derniers jours (les retry ne sont jamais journalisés).");
        $this->table(
            ['Type', 'Total', 'Acceptées', '%', 'Refusées', '%', 'Conflits', '%', 'Délai p50 (s)', 'Délai p95 (s)'],
            array_map(static fn (array $line): array => [
                $line['type'], $line['total'], $line['accepted'], $line['acceptedRate'], $line['rejected'], $line['rejectedRate'],
                $line['conflict'], $line['conflictRate'], $line['p50Seconds'] ?? '-', $line['p95Seconds'] ?? '-',
            ], $data['types']),
        );

        if ($data['devices'] !== []) {
            $this->table(['Appareil', 'Total', 'Échecs', 'Refusées', 'Conflits'], array_map(array_values(...), $data['devices']));
        }

        return self::SUCCESS;
    }
}
