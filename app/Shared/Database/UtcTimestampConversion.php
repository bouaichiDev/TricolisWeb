<?php

declare(strict_types=1);

namespace App\Shared\Database;

use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use RuntimeException;

/**
 * Le moteur de la migration `convert_timestamps_to_utc_session`, qui en explique le pourquoi.
 *
 * - **Le fuseau d'origine** est lu avant le `SET` (`UtcSourceZone`) et noté : une reprise garde celui du début. UTC : rien à faire.
 * - **Exactement une fois, reprenable** : chaque lot et sa progression sont validés ensemble.
 * - **Le marqueur survit à la fin** (`@complete`) : si le processus meurt entre la dernière écriture et la ligne de
 *   `migrations`, la relance ne reconvertit pas. Seule la migration suivante supprime la table, une fois cette ligne écrite.
 * - **Deux `migrate` simultanés** : un verrou nommé de MySQL fait échouer le second aussitôt, et qui a lu la liste des
 *   migrations avant la fin du premier retrouve la ligne de `migrations` et ne fait rien.
 * - **Un déclencheur sur ces tables arrête tout**, avant d'écrire : il réagirait à la conversion (`TimestampSchema`).
 */
final class UtcTimestampConversion
{
    public const string PROGRESS = 'utc_conversion_progress';

    public const string COMPLETE = '@complete';

    private const string ZONE = '@zone';

    private const string DONE = 'done';

    private const int BATCH = 5000;

    public function __construct(private readonly string $migration) {}

    public function run(string $direction): void
    {
        if (! in_array(DB::getDriverName(), ['mysql', 'mariadb'], true)) {
            return;
        }
        $detected = UtcSourceZone::resolve();
        DB::statement("SET time_zone = '+00:00'");
        $this->lock();

        try {
            if (! $this->alreadyRecorded($direction)) {
                $this->convert($direction, $detected);
            }
        } finally {
            DB::selectOne('SELECT RELEASE_LOCK(?) AS released', [self::lockName()]);
        }
    }

    public static function lockName(): string
    {
        return mb_substr('utc_conversion:'.DB::getDatabaseName(), 0, 64);
    }

    private function lock(): void
    {
        if ((int) DB::selectOne('SELECT GET_LOCK(?, 0) AS taken', [self::lockName()])->taken !== 1) {
            throw new RuntimeException('Une autre conversion UTC est en cours sur cette base : attendez sa fin avant de relancer `migrate`.');
        }
    }

    /** Un autre `migrate` a fini pendant que celui-ci attendait : `up` déjà inscrit, ou `down` déjà effacé. */
    private function alreadyRecorded(string $direction): bool
    {
        $table = config('database.migrations.table') ?: 'migrations';
        if (! Schema::hasTable($table)) {
            return false;
        }
        $recorded = DB::table($table)->where('migration', $this->migration)->exists();

        return $direction === 'up' ? $recorded : ! $recorded;
    }

    private function convert(string $direction, ?string $detected): void
    {
        $rows = Schema::hasTable(self::PROGRESS) ? DB::table(self::PROGRESS)->get() : collect();
        $complete = $rows->firstWhere('table_name', self::COMPLETE);
        if ($complete !== null && $complete->direction === $direction) {
            return;
        }
        if ($complete === null && $rows->contains(static fn (object $row): bool => $row->direction !== $direction)) {
            throw new RuntimeException('Une conversion UTC dans l’autre sens est restée inachevée : terminez-la d’abord.');
        }
        // L'autre sens achevé : ses marques ne valent plus. Une conversion commencée garde son fuseau, quoi que dise le serveur depuis.
        $progress = $complete === null ? $rows->pluck('last_key', 'table_name')->map(strval(...))->all() : [];
        $zone = $progress[self::ZONE] ?? $detected;
        if ($zone === null) {
            return;
        }
        UtcSourceZone::assertConvertible($zone);
        $tables = TimestampSchema::tables();
        TimestampSchema::refuseTriggers(array_keys($tables));
        $this->openProgress($complete !== null);
        $this->save($direction, self::ZONE, $zone);

        $quoted = DB::getPdo()->quote($zone);
        [$from, $to] = $direction === 'up' ? ["'+00:00'", $quoted] : [$quoted, "'+00:00'"];
        foreach ($tables as $table => $columns) {
            if (($progress[$table] ?? null) !== self::DONE) {
                $this->convertTable($direction, $table, $columns, $from, $to, $progress[$table] ?? null);
            }
        }
        $this->save($direction, self::COMPLETE, self::DONE);
    }

    private function openProgress(bool $reset): void
    {
        if (! Schema::hasTable(self::PROGRESS)) {
            Schema::create(self::PROGRESS, static function (Blueprint $table): void {
                $table->string('table_name', 64)->primary();
                $table->string('direction', 4);
                $table->string('last_key', 255);
            });
        }
        if ($reset) {
            DB::table(self::PROGRESS)->delete();
        }
    }

    /**
     * Un seul `UPDATE` par lot, toutes les colonnes posées : aucun `ON UPDATE CURRENT_TIMESTAMP` ne se déclenche.
     *
     * @param  list<string>  $columns
     */
    private function convertTable(string $direction, string $table, array $columns, string $from, string $to, ?string $after): void
    {
        $sets = implode(', ', array_map(static fn (string $c): string => "`{$c}` = CONVERT_TZ(`{$c}`, {$from}, {$to})", $columns));
        $key = TimestampSchema::singleKey($table);

        if ($key === null) {
            // Clé composée ou absente : pas de borne fiable, un seul `UPDATE`, atomique lui aussi.
            $this->step($direction, $table, "UPDATE `{$table}` SET {$sets}", [], self::DONE);

            return;
        }
        while (($upper = TimestampSchema::batchEnd($table, $key, $after, self::BATCH)) !== null) {
            $where = $after === null ? "`{$key}` <= ?" : "`{$key}` > ? AND `{$key}` <= ?";
            $this->step($direction, $table, "UPDATE `{$table}` SET {$sets} WHERE {$where}", $after === null ? [$upper] : [$after, $upper], $upper);
            $after = $upper;
        }
        $this->save($direction, $table, self::DONE);
    }

    /**
     * @param  list<string>  $bindings
     */
    private function step(string $direction, string $table, string $sql, array $bindings, string $progress): void
    {
        DB::transaction(function () use ($direction, $table, $sql, $bindings, $progress): void {
            DB::update($sql, $bindings);
            $this->save($direction, $table, $progress);
        });
    }

    private function save(string $direction, string $table, string $value): void
    {
        DB::table(self::PROGRESS)->updateOrInsert(['table_name' => $table], ['direction' => $direction, 'last_key' => $value]);
    }
}
