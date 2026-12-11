<?php

declare(strict_types=1);

namespace Tests\Support;

use Illuminate\Support\Facades\DB;

/**
 * Le montage des tests de conversion UTC : une base à part, créée et supprimée ici, hors de `RefreshDatabase`. Le fuseau
 * d'origine est **forcé à `+01:00`** (`DB_UTC_SOURCE_ZONE`, jamais `SET GLOBAL` sur un serveur partagé) : sur une
 * machine en UTC, avec une source `SYSTEM`, la conversion ne ferait rien et les tests ne prouveraient rien.
 */
final class UtcConversionFixture
{
    public const string SOURCE = '+01:00';

    public const string MIGRATION = '2026_11_03_120000_convert_timestamps_to_utc_session';

    /** @param  object  $test  le test en cours : y sont posés `migration`, `name`, `source`, `read`, `instants`. */
    public static function open(object $test): void
    {
        $test->original = config('database.connections.mysql.database');
        $test->fixture = $test->original.'_utcfix';
        DB::statement("CREATE DATABASE IF NOT EXISTS `{$test->fixture}`");
        config(['database.connections.mysql.database' => $test->fixture, 'database.utc_conversion_source' => self::SOURCE]);
        DB::purge('mysql');
        $test->source = static fn (?string $zone = null) => DB::statement('SET time_zone = ?', [$zone ?? self::SOURCE]);
        ($test->source)();
        DB::statement('CREATE TABLE simple (id INT PRIMARY KEY, a TIMESTAMP NULL, b TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP, d DATETIME NULL)');
        DB::statement('CREATE TABLE composite (x INT, y INT, a TIMESTAMP NULL, PRIMARY KEY (x, y))');
        DB::statement('CREATE TABLE nokey (a TIMESTAMP NULL)');
        DB::statement('CREATE TABLE with_generated (id INT PRIMARY KEY, a TIMESTAMP NULL, g TIMESTAMP GENERATED ALWAYS AS (a) STORED)');
        DB::statement('CREATE TABLE no_timestamps (id INT PRIMARY KEY, d DATETIME NULL)');
        $test->migration = require database_path('migrations/'.self::MIGRATION.'.php');
        $test->name = self::MIGRATION;
        // Été, hiver, autour des changements d'heure (qui ne sont rien pour un décalage fixe, tout pour `SYSTEM`), et valeurs nulles.
        $values = ['2026-07-01 12:00:00', '2026-01-15 09:30:00', '2026-10-25 01:30:00', '2026-10-25 02:30:00', '2026-10-25 03:30:00', '2026-03-22 01:59:59', '2026-03-22 03:00:00', null];
        foreach ($values as $i => $value) {
            DB::table('simple')->insert(['id' => $i + 1, 'a' => $value, 'b' => $value ?? '2026-06-01 00:00:00', 'd' => $value]);
            DB::table('composite')->insert(['x' => 1, 'y' => $i, 'a' => $value]);
            DB::table('nokey')->insert(['a' => $value]);
            DB::table('with_generated')->insert(['id' => $i + 1, 'a' => $value]);
        }
        DB::table('no_timestamps')->insert(['id' => 1, 'd' => '2026-07-01 12:00:00']);
        $test->read = static fn (string $table, string $column, string $order): array => DB::table($table)->orderBy($order)->pluck($column)->all();
        $test->instants = static fn (): array => array_map(static fn (object $row): ?int => $row->t === null ? null : (int) $row->t, DB::select('SELECT UNIX_TIMESTAMP(a) AS t FROM simple ORDER BY id'));
    }

    public static function close(object $test): void
    {
        DB::statement("DROP DATABASE IF EXISTS `{$test->fixture}`");
        config(['database.connections.mysql.database' => $test->original, 'database.utc_conversion_source' => null]);
        DB::purge('mysql');
    }
}
