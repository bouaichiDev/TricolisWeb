<?php

declare(strict_types=1);

use App\Shared\Database\UtcTimestampConversion;
use Illuminate\Database\Migrations\Migration;

/**
 * Bascule de la session MySQL en UTC, sans changer une seule date lue.
 *
 * L'application écrit de l'UTC, mais sa session héritait de `@@global.time_zone` : MySQL prenait ces chaînes pour de
 * l'heure de ce fuseau. Un `TIMESTAMP` stocke un instant : passer simplement en `+00:00` ferait reculer d'une heure
 * les valeurs écrites en heure d'été (`docs/mobile/retention.md`). Chaque valeur prend donc pour instant la chaîne que
 * l'application lisait : `c = CONVERT_TZ(c, '+00:00', <fuseau d'origine>)`, en session `+00:00`.
 *
 * - **Le fuseau d'origine se lit** (`UtcSourceZone`) : `SYSTEM` et les décalages numériques n'exigent pas les tables de
 *   fuseaux ; un fuseau nommé sans elles arrête tout ; déjà en UTC, rien ne change, ni sur une base vide.
 * - Les `DATETIME` n'ont pas de fuseau, on n'y touche pas ; un `NULL` reste `NULL` ; une colonne générée se recalcule seule.
 * - **Exactement une fois, reprenable**, y compris après une panne juste avant l'écriture dans `migrations`, et jamais
 *   deux en même temps (`UtcTimestampConversion`). La table `utc_conversion_progress` reste jusqu'à la migration suivante.
 *
 * À lancer application arrêtée (`php artisan down`, files et planificateur à l'arrêt) : une écriture faite pendant
 * la conversion pourrait être décalée. `down()` rend les instants d'origine, à une réserve près : une heure écrite depuis,
 * tombée dans le trou d'un changement d'heure du fuseau d'origine, n'y existe pas et ressort décalée. Après `down()`,
 * poser `DB_TIMEZONE=SYSTEM` (ou le fuseau d'origine).
 */
return new class extends Migration
{
    public $withinTransaction = false;

    public function up(): void
    {
        $this->conversion()->run('up');
    }

    public function down(): void
    {
        $this->conversion()->run('down');
    }

    private function conversion(): UtcTimestampConversion
    {
        return new UtcTimestampConversion(pathinfo(__FILE__, PATHINFO_FILENAME));
    }
};
