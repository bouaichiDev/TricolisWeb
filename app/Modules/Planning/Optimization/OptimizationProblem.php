<?php

declare(strict_types=1);

namespace App\Modules\Planning\Optimization;

use App\Modules\Planning\DTOs\DistanceMatrix;

/**
 * Le problème posé au solveur, en entiers : indices de matrice, secondes depuis le départ.
 *
 * Indice 0 : le dépôt (départ et arrivée, le modèle n'a pas d'arrivée distincte).
 * Indices 1..n : les arrêts, dans l'ordre **actuel** (l'ordre identité est la référence).
 */
final readonly class OptimizationProblem
{
    /**
     * @param  list<string>  $stopIds  `stopIds[i - 1]` est l'arrêt d'indice i
     * @param  array<int, int>  $service  secondes de service par indice
     * @param  array<int, array{0: ?int, 1: ?int}>  $windows  [ouverture, fermeture] en secondes depuis le départ ; vide sans départ connu
     * @param  array<int, array{0: float, 1: float}>  $deltas  charge (kg, m³) prise (+) ou déposée (−)
     * @param  array{0: float, 1: float}  $initialLoad  chargée au dépôt (kg, m³)
     * @param  array{0: ?float, 1: ?float}  $capacity  (kg, m³), `null` = inconnue, non contrôlée
     * @param  list<array{0: int, 1: int}>  $precedence  [avant, après]
     * @param  array<int, int>  $locked  position (0..n-1) => indice d'arrêt qui l'occupe
     */
    public function __construct(
        public array $stopIds,
        public DistanceMatrix $matrix,
        public array $service,
        public array $windows,
        public array $deltas,
        public array $initialLoad,
        public array $capacity,
        public array $precedence,
        public array $locked,
        public int $breakAfterSeconds = 0,
        public int $breakSeconds = 0,
    ) {}

    public function size(): int
    {
        return count($this->stopIds);
    }

    /** L'ordre actuel : 1..n. @return list<int> */
    public function identity(): array
    {
        return $this->size() === 0 ? [] : range(1, $this->size());
    }

    /** @param  list<int>  $order @return list<string> */
    public function stopIdsOf(array $order): array
    {
        return array_map(fn (int $index): string => $this->stopIds[$index - 1], $order);
    }
}
