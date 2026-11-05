<?php

declare(strict_types=1);

namespace App\Console\Commands;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Mobile\Actions\PurgeUnattachedMedia;
use App\Modules\Organizations\Models\Organization;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Config;

/**
 * Purge les `mobile_upload` jamais rattachés (`docs/mobile/retention.md`). Refuse un délai que `mobile.driver.max_offline_days`
 * rattraperait : une opération encore en file sur un appareil citerait un média disparu. Une entrée d'audit par
 * organisation touchée, compteurs seulement ; la simulation n'écrit rien.
 */
class MobileMediaPurgeCommand extends Command
{
    public const string AUDIT_ACTION = 'mobile_media.purged';

    protected $signature = 'tricolis:mobile-media-purge {--dry-run : Compter sans rien effacer}';

    protected $description = 'Purge les médias mobiles qu’aucune opération n’a rattachés';

    public function handle(PurgeUnattachedMedia $purge, WriteAuditLog $audit): int
    {
        $days = Config::integer('mobile_security.unattached_media_days', 30);
        $offline = Config::integer('mobile.driver.max_offline_days', 7);
        if ($days <= $offline) {
            $this->error("Délai de purge de {$days} jours : il doit dépasser les {$offline} jours qu’une opération peut passer hors ligne. Rien n’a été effacé.");

            return self::FAILURE;
        }

        $dryRun = (bool) $this->option('dry-run');
        $totals = $purge->execute(now()->subDays($days), $dryRun);

        if (! $dryRun) {
            foreach (Organization::whereKey(array_keys($totals))->get(['id']) as $organization) {
                $audit->execute($organization->id, null, self::AUDIT_ACTION, $organization, null, ['days' => $days, ...$totals[$organization->id]]);
            }
        }

        $this->info($dryRun ? 'Simulation : rien n’a été écrit.' : 'Purge appliquée.');
        $this->table(['Organisation', 'Médias', 'Octets'], array_map(null, array_keys($totals), array_column($totals, 'purged'), array_column($totals, 'bytes')));

        return self::SUCCESS;
    }
}
