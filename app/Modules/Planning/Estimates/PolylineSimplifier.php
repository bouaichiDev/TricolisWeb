<?php

declare(strict_types=1);

namespace App\Modules\Planning\Estimates;

/**
 * Réduit un tracé à au plus `$max` points (Douglas-Peucker, tolérance croissante).
 *
 * Les extrémités sont toujours gardées ; les coordonnées sont arrondies à 5 décimales (≈ 1 m).
 */
final class PolylineSimplifier
{
    public const int MAX_POINTS = 2500;

    /**
     * @param  list<array{0: float, 1: float}>  $points
     * @return list<array{0: float, 1: float}>
     */
    public static function simplify(array $points, int $max = self::MAX_POINTS): array
    {
        $points = array_values($points);

        if (count($points) > $max) {
            for ($tolerance = 0.00001; $tolerance < 10.0; $tolerance *= 2) {
                $kept = self::douglasPeucker($points, $tolerance);

                if (count($kept) <= $max) {
                    $points = $kept;

                    break;
                }
            }
        }

        // Garde-fou : un tracé dégénéré est échantillonné régulièrement.
        if (count($points) > $max) {
            $step = (count($points) - 1) / ($max - 1);
            $points = array_map(static fn (int $i): array => $points[(int) round($i * $step)], range(0, $max - 1));
        }

        return array_map(static fn (array $point): array => [round($point[0], 5), round($point[1], 5)], $points);
    }

    /**
     * @param  list<array{0: float, 1: float}>  $points
     * @return list<array{0: float, 1: float}>
     */
    private static function douglasPeucker(array $points, float $tolerance): array
    {
        $last = count($points) - 1;
        $keep = [0 => true, $last => true];
        $stack = [[0, $last]];

        while ($stack !== []) {
            [$first, $end] = array_pop($stack);
            $farthest = null;
            $distance = $tolerance;

            for ($i = $first + 1; $i < $end; $i++) {
                $d = self::distance($points[$i], $points[$first], $points[$end]);

                if ($d > $distance) {
                    [$farthest, $distance] = [$i, $d];
                }
            }

            if ($farthest !== null) {
                $keep[$farthest] = true;
                $stack[] = [$first, $farthest];
                $stack[] = [$farthest, $end];
            }
        }

        ksort($keep);

        return array_map(static fn (int $i): array => $points[$i], array_keys($keep));
    }

    /** Distance (en degrés) d'un point au segment [a, b]. */
    private static function distance(array $p, array $a, array $b): float
    {
        [$dx, $dy] = [$b[0] - $a[0], $b[1] - $a[1]];
        $length = $dx * $dx + $dy * $dy;
        $t = $length === 0.0 ? 0.0 : max(0.0, min(1.0, (($p[0] - $a[0]) * $dx + ($p[1] - $a[1]) * $dy) / $length));

        return hypot($p[0] - ($a[0] + $t * $dx), $p[1] - ($a[1] + $t * $dy));
    }
}
