<?php

declare(strict_types=1);

namespace App\Modules\Resources\DTOs;

/** Une ressource telle qu’elle était à un instant : caractéristiques, aptitudes, capacités, horaires et coûts. */
final readonly class ResourceSnapshot
{
    /**
     * @param  array<string, mixed>  $characteristics  colonnes en snake_case
     * @param  list<array<string, mixed>>  $qualifications
     * @param  array<string, string>  $capacities  code d’unité => valeur à 4 décimales
     * @param  list<array<string, mixed>>  $workSlots  périodes valides ce jour-là, avec leurs plages
     * @param  list<array<string, mixed>>  $costs
     * @param  string  $at  instant ISO 8601, avec le décalage de l’organisation
     * @param  bool  $versioned  faux : colonnes actuelles, faute d’historique
     */
    public function __construct(
        public array $characteristics,
        public array $qualifications,
        public array $capacities,
        public array $workSlots,
        public array $costs,
        public string $at,
        public bool $versioned,
    ) {}

    /** Même instantané sans les coûts (appelant sans `resources.costs.view`). */
    public function withoutCosts(): self
    {
        return new self($this->characteristics, $this->qualifications, $this->capacities, $this->workSlots, [], $this->at, $this->versioned);
    }
}
