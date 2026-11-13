<?php

declare(strict_types=1);

namespace App\Modules\Planning\Optimization;

/**
 * Évalue un ordre de passage : métriques et coût à minimiser.
 *
 * Coût lexicographique par poids : contraintes dures (précédence, capacité,
 * segment sans route) ≫ retard sur fenêtre ≫ temps (conduite + attente) et distance.
 * Les fenêtres sont donc « dures avec repli » : un ordre sans retard l'emporte
 * toujours s'il existe, sinon le moindre retard.
 */
final class RouteCost
{
    private const float HARD = 1e9;

    private const float LATE = 100.0;

    private const float METER = 0.01;

    /**
     * @param  list<int>  $order
     * @return array{distanceMeters: int, drivingSeconds: int, waitingSeconds: int, serviceSeconds: int, breakSeconds: int, latenessSeconds: int, lateStops: int, durationSeconds: int, violations: array{precedence: int, capacity: int, unreachable: int}, cost: float}
     */
    public static function evaluate(OptimizationProblem $problem, array $order): array
    {
        $m = $problem->matrix;
        $t = $work = $distance = $driving = $waiting = $service = $breaks = $lateness = $lateStops = $unreachable = $overloads = 0;
        [$weight, $volume] = $problem->initialLoad;
        [$maxWeight, $maxVolume] = $problem->capacity;
        $overloads += self::over($weight, $maxWeight) + self::over($volume, $maxVolume);
        $position = [];
        $previous = 0;

        foreach ([...$order, 0] as $rank => $index) {
            $travel = $m->duration($previous, $index);
            $unreachable += $travel === null ? 1 : 0;
            $travel ??= 0;

            if ($problem->breakAfterSeconds > 0 && $work > 0 && $work + $travel > $problem->breakAfterSeconds) {
                [$t, $breaks, $work] = [$t + $problem->breakSeconds, $breaks + $problem->breakSeconds, 0];
            }

            $t += $travel;
            $work += $travel;
            $driving += $travel;
            $distance += (int) $m->distance($previous, $index);
            $previous = $index;

            if ($index === 0) {
                break;
            }

            $position[$index] = $rank;
            [$from, $to] = $problem->windows[$index] ?? [null, null];

            if ($from !== null && $t < $from) {
                $waiting += $from - $t;
                $work = $from - $t >= $problem->breakSeconds && $problem->breakSeconds > 0 ? 0 : $work;
                $t = $from;
            }

            $serviceDuration = $problem->service[$index] ?? 0;
            if ($problem->breakAfterSeconds > 0 && $work > 0 && $work + $serviceDuration > $problem->breakAfterSeconds) {
                [$t, $breaks, $work] = [$t + $problem->breakSeconds, $breaks + $problem->breakSeconds, 0];
            }

            if ($to !== null && $t > $to) {
                $lateness += $t - $to;
                $lateStops++;
            }

            $t += $serviceDuration;
            $work += $serviceDuration;
            $service += $serviceDuration;
            $weight += $problem->deltas[$index][0] ?? 0.0;
            $volume += $problem->deltas[$index][1] ?? 0.0;
            $overloads += self::over($weight, $maxWeight) + self::over($volume, $maxVolume);
        }

        $precedence = 0;

        foreach ($problem->precedence as [$before, $after]) {
            $precedence += isset($position[$before], $position[$after]) && $position[$before] > $position[$after] ? 1 : 0;
        }

        return [
            'distanceMeters' => $distance,
            'drivingSeconds' => $driving,
            'waitingSeconds' => $waiting,
            'serviceSeconds' => $service,
            'breakSeconds' => $breaks,
            'latenessSeconds' => $lateness,
            'lateStops' => $lateStops,
            'durationSeconds' => $t,
            'violations' => ['precedence' => $precedence, 'capacity' => $overloads, 'unreachable' => $unreachable],
            'cost' => self::HARD * ($precedence + $overloads + $unreachable) + self::LATE * $lateness + $driving + $waiting + self::METER * $distance,
        ];
    }

    private static function over(float $load, ?float $capacity): int
    {
        return $capacity !== null && $load > $capacity + 1e-6 ? 1 : 0;
    }
}
