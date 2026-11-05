<?php

declare(strict_types=1);

namespace App\Console\Commands;

use App\Shared\Database\UtcSourceZone;
use App\Shared\Database\UtcTimestampConversion;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Révèle une session MySQL qui n'est pas en UTC : `NOW()` comparé à `UTC_TIMESTAMP()`, sur la vraie connexion. Sur un
 * fuseau à heure d'été, une heure peut ne pas exister et faire échouer l'écriture d'un `TIMESTAMP`, et chaque date lue serait
 * fausse d'autant. Code de sortie non nul aussi pour une conversion UTC inachevée : utilisable après déploiement.
 *
 * Le réglage du serveur est dit, sans faire échouer : `@@global.time_zone` et `@@system_time_zone` ne concernent pas
 * l'application, qui pose son fuseau de session, mais un client SQL ou une sauvegarde lue sans `SET time_zone` y lit un décalage.
 */
class DatabaseTimezoneCheckCommand extends Command
{
    protected $signature = 'tricolis:db-timezone-check';

    protected $description = 'Vérifie que la session MySQL de l’application est en UTC, et dit le réglage du serveur';

    public function handle(): int
    {
        $row = DB::selectOne('SELECT @@session.time_zone AS session_zone, @@global.time_zone AS global_zone, @@system_time_zone AS system_zone, TIMESTAMPDIFF(SECOND, UTC_TIMESTAMP(), NOW()) AS offset_seconds');
        $this->line("Serveur MySQL : @@global.time_zone = {$row->global_zone}, @@system_time_zone = {$row->system_zone}.");

        if (UtcSourceZone::normalize((string) $row->global_zone, (string) $row->system_zone) !== null) {
            $this->warn('Le serveur n’est pas en UTC : un client qui ne pose pas `SET time_zone = \'+00:00\'` lit ces dates décalées.');
        }

        if ((int) $row->offset_seconds !== 0 || ! in_array($row->session_zone, ['+00:00', 'UTC'], true)) {
            $this->error("Session MySQL hors UTC : {$row->session_zone}, décalage de {$row->offset_seconds} s. Voir docs/mobile/retention.md.");

            return self::FAILURE;
        }

        if ($this->conversionUnfinished()) {
            $this->error('Conversion UTC inachevée (`'.UtcTimestampConversion::PROGRESS.'`) : des dates sont encore décalées. Relancez `migrate`, application arrêtée.');

            return self::FAILURE;
        }
        $this->info("Session MySQL en UTC ({$row->session_zone}).");

        return self::SUCCESS;
    }

    private function conversionUnfinished(): bool
    {
        return Schema::hasTable(UtcTimestampConversion::PROGRESS)
            && DB::table(UtcTimestampConversion::PROGRESS)->exists()
            && ! DB::table(UtcTimestampConversion::PROGRESS)->where('table_name', UtcTimestampConversion::COMPLETE)->exists();
    }
}
