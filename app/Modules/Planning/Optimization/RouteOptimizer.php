<?php

declare(strict_types=1);

namespace App\Modules\Planning\Optimization;

/**
 * Solveur maison : insertion constructive, puis 2-opt et Or-opt, dans un budget de temps.
 *
 * - les arrêts verrouillés (demandés, ou déjà arrivés / faits) gardent leur position ;
 *   seuls les autres se permutent sur les positions libres ;
 * - insertion : les chargements avant leurs livraisons, puis par fermeture de fenêtre ;
 * - amélioration : première amélioration trouvée, jusqu'à stabilité ou fin du budget ;
 * - déterministe : la graine ne fait que décaler le point de départ des balayages.
 * Ne rend jamais pire que l'ordre actuel.
 */
final class RouteOptimizer
{
    private float $deadline = 0.0;

    /**
     * @return array{order: list<int>, metrics: array<string, mixed>, timedOut: bool}
     */
    public function solve(OptimizationProblem $problem, int $budgetMs, int $seed = 42): array
    {
        $this->deadline = microtime(true) + max(1, $budgetMs) / 1000;
        $free = array_values(array_diff($problem->identity(), array_values($problem->locked)));
        $best = $free;
        $bestCost = $this->cost($problem, $best);
        $built = $this->construct($problem, $free);

        if (($cost = $this->cost($problem, $built)) < $bestCost) {
            [$best, $bestCost] = [$built, $cost];
        }

        $shift = $seed;
        $improved = true;

        while ($improved && ! $this->timeUp()) {
            $improved = false;
            $count = count($best);
            $shift = ($shift * 1103515245 + 12345) & 0x7FFFFFFF;

            foreach ($this->moves($count, $count === 0 ? 0 : $shift % $count) as [$kind, $i, $j, $length]) {
                if ($this->timeUp()) {
                    break;
                }

                $candidate = $kind === '2opt' ? $this->reverse($best, $i, $j) : $this->relocate($best, $i, $j, $length);

                if (($cost = $this->cost($problem, $candidate)) < $bestCost - 1e-6) {
                    [$best, $bestCost, $improved] = [$candidate, $cost, true];

                    break;
                }
            }
        }

        $order = $this->assemble($problem, $best);

        return ['order' => $order, 'metrics' => RouteCost::evaluate($problem, $order), 'timedOut' => $this->timeUp()];
    }

    /** Pose chaque arrêt libre à la meilleure place de l'ordre partiel. @param list<int> $free @return list<int> */
    private function construct(OptimizationProblem $problem, array $free): array
    {
        $after = [];

        foreach ($problem->precedence as [$before, $next]) {
            $after[$next][] = $before;
        }

        // Chargements d'abord (un arrêt qui en précède d'autres), puis fermeture de fenêtre.
        usort($free, static fn (int $a, int $b): int => [isset($after[$a]) ? 1 : 0, $problem->windows[$a][1] ?? PHP_INT_MAX, $a]
            <=> [isset($after[$b]) ? 1 : 0, $problem->windows[$b][1] ?? PHP_INT_MAX, $b]);
        $partial = [];

        foreach ($free as $stop) {
            [$bestAt, $bestCost] = [0, INF];

            for ($at = 0; $at <= count($partial); $at++) {
                $candidate = [...array_slice($partial, 0, $at), $stop, ...array_slice($partial, $at)];

                if (($cost = $this->cost($problem, $candidate)) < $bestCost) {
                    [$bestAt, $bestCost] = [$at, $cost];
                }
            }

            array_splice($partial, $bestAt, 0, [$stop]);
        }

        return $partial;
    }

    /** @return iterable<array{0: string, 1: int, 2: int, 3: int}> */
    private function moves(int $count, int $offset): iterable
    {
        for ($step = 0; $step < $count; $step++) {
            $i = ($step + $offset) % $count;

            for ($j = $i + 1; $j < $count; $j++) {
                yield ['2opt', $i, $j, 0];
            }

            foreach ([1, 2, 3] as $length) {
                for ($to = 0; $to <= $count - $length; $to++) {
                    if ($to !== $i && $i + $length <= $count) {
                        yield ['oropt', $i, $to, $length];
                    }
                }
            }
        }
    }

    /** @param list<int> $order @return list<int> */
    private function reverse(array $order, int $i, int $j): array
    {
        return [...array_slice($order, 0, $i), ...array_reverse(array_slice($order, $i, $j - $i + 1)), ...array_slice($order, $j + 1)];
    }

    /** @param list<int> $order @return list<int> */
    private function relocate(array $order, int $from, int $to, int $length): array
    {
        $segment = array_splice($order, $from, $length);
        array_splice($order, min($to, count($order)), 0, $segment);

        return $order;
    }

    /** @param list<int> $free */
    private function cost(OptimizationProblem $problem, array $free): float
    {
        return RouteCost::evaluate($problem, $this->assemble($problem, $free))['cost'];
    }

    /**
     * Arrêts verrouillés à leur position, arrêts libres dans l'ordre donné sur les autres.
     * Un ordre partiel (construction) laisse les positions libres restantes vides.
     *
     * @param  list<int>  $free
     * @return list<int>
     */
    private function assemble(OptimizationProblem $problem, array $free): array
    {
        $order = [];
        $next = 0;

        for ($position = 0; $position < $problem->size(); $position++) {
            if (isset($problem->locked[$position])) {
                $order[] = $problem->locked[$position];
            } elseif ($next < count($free)) {
                $order[] = $free[$next++];
            }
        }

        return $order;
    }

    private function timeUp(): bool
    {
        return microtime(true) >= $this->deadline;
    }
}
