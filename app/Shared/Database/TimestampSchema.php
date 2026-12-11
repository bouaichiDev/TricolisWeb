<?php

declare(strict_types=1);

namespace App\Shared\Database;

use Illuminate\Support\Facades\DB;
use RuntimeException;

/**
 * Ce que la conversion UTC lit du schéma (`UtcTimestampConversion`) : aucune liste en dur.
 */
final class TimestampSchema
{
    /**
     * Les tables et leurs colonnes `TIMESTAMP` écrivables.
     *
     * @return array<string, list<string>>
     */
    public static function tables(): array
    {
        $rows = DB::select(<<<'SQL'
            SELECT c.TABLE_NAME AS name, c.COLUMN_NAME AS col
            FROM information_schema.COLUMNS c
            JOIN information_schema.TABLES t ON t.TABLE_SCHEMA = c.TABLE_SCHEMA AND t.TABLE_NAME = c.TABLE_NAME
            WHERE c.TABLE_SCHEMA = DATABASE() AND c.DATA_TYPE = 'timestamp' AND c.GENERATION_EXPRESSION = '' AND t.TABLE_TYPE = 'BASE TABLE'
            ORDER BY c.TABLE_NAME, c.ORDINAL_POSITION
            SQL);
        $tables = [];
        foreach ($rows as $row) {
            $tables[$row->name][] = $row->col;
        }

        return $tables;
    }

    /**
     * @param  list<string>  $tables
     */
    public static function refuseTriggers(array $tables): void
    {
        $triggers = DB::table('information_schema.TRIGGERS')->whereRaw('EVENT_OBJECT_SCHEMA = DATABASE()')
            ->where('EVENT_MANIPULATION', 'UPDATE')->whereIn('EVENT_OBJECT_TABLE', $tables)->pluck('TRIGGER_NAME')->all();

        if ($triggers !== []) {
            throw new RuntimeException('Conversion UTC refusée, déclencheurs à revoir d’abord : '.implode(', ', $triggers));
        }
    }

    /** La colonne de clé primaire, si elle est seule. */
    public static function singleKey(string $table): ?string
    {
        $keys = DB::table('information_schema.KEY_COLUMN_USAGE')->whereRaw('TABLE_SCHEMA = DATABASE()')
            ->where('TABLE_NAME', $table)->where('CONSTRAINT_NAME', 'PRIMARY')->pluck('COLUMN_NAME');

        return $keys->count() === 1 ? (string) $keys->first() : null;
    }

    public static function batchEnd(string $table, string $key, ?string $after, int $size): ?string
    {
        $where = $after === null ? '' : "WHERE `{$key}` > ?";
        $row = DB::selectOne(
            "SELECT MAX(k) AS upper_key FROM (SELECT `{$key}` AS k FROM `{$table}` {$where} ORDER BY `{$key}` LIMIT {$size}) batch",
            $after === null ? [] : [$after],
        );

        return $row->upper_key === null ? null : (string) $row->upper_key;
    }
}
