<?php

declare(strict_types=1);

namespace App\Modules\PackageAnomalies\Support;

/**
 * Les codes des anomalies de colis, lus en configuration (`package_anomalies`) :
 * aucun n'est écrit en dur dans la logique. Une anomalie est résolue quand elle
 * a été retrouvée ou régularisée ; ces deux états sont définitifs.
 */
final class AnomalyCodes
{
    public static function open(): string
    {
        return self::status('open');
    }

    public static function investigating(): string
    {
        return self::status('investigating');
    }

    public static function awaitingApproval(): string
    {
        return self::status('awaiting_approval');
    }

    public static function found(): string
    {
        return self::status('found');
    }

    public static function regularized(): string
    {
        return self::status('regularized');
    }

    /** @return list<string> */
    public static function statuses(): array
    {
        return array_values((array) config('package_anomalies.statuses'));
    }

    /** @return list<string> */
    public static function unresolved(): array
    {
        return [self::open(), self::investigating(), self::awaitingApproval()];
    }

    /** @return list<string> */
    public static function finals(): array
    {
        return [self::found(), self::regularized()];
    }

    public static function isFinal(string $status): bool
    {
        return in_array($status, self::finals(), true);
    }

    public static function missing(): string
    {
        return 'missing';
    }

    public static function damaged(): string
    {
        return 'damaged';
    }

    public static function reappeared(): string
    {
        return 'reappeared';
    }

    /** @return list<string> */
    public static function types(): array
    {
        return array_keys((array) config('package_anomalies.types'));
    }

    /** @return list<string> */
    public static function manualTypes(): array
    {
        return array_values((array) config('package_anomalies.manual_types'));
    }

    /** @return list<string> */
    public static function holdsStockTypes(): array
    {
        return array_values((array) config('package_anomalies.holds_stock_types'));
    }

    /** @return list<string> */
    public static function blocksCirculationTypes(): array
    {
        return array_values((array) config('package_anomalies.blocks_circulation_types'));
    }

    public static function typeLabel(string $type): string
    {
        return (string) (config("package_anomalies.types.{$type}") ?? $type);
    }

    private static function status(string $role): string
    {
        return (string) config("package_anomalies.statuses.{$role}");
    }
}
