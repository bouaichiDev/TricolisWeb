<?php

declare(strict_types=1);

namespace App\Modules\Planning\DTOs;

/**
 * Ce que le géocodage a trouvé pour une adresse, et à quel point il en est sûr.
 *
 * `confidence` : `matchConfidence.score` de TomTom (1 = parfait, 0 = rien) ;
 * `null` pour un fournisseur qui ne le donne pas.
 */
final readonly class GeocodeMatch
{
    public function __construct(
        public float $latitude,
        public float $longitude,
        public ?float $confidence,
        /** `Point Address`, `Address Range`, `Street`, `Geography`… */
        public ?string $type,
        public ?string $formattedAddress,
        public string $provider,
        /** Point d'accès principal (`entryPoints[main]`), utile au livreur. */
        public ?array $entryPoint = null,
    ) {}

    /** Assez précis pour situer un arrêt sans validation manuelle. */
    public function precise(): bool
    {
        $threshold = (float) config('services.tomtom.min_match_confidence', 0.8);

        return in_array($this->type, ['Point Address', 'Address Range'], true)
            && $this->confidence !== null && $this->confidence >= $threshold;
    }

    /** Assez sûr pour écrire des coordonnées sur l'adresse. */
    public function usable(): bool
    {
        return $this->confidence === null
            || $this->confidence >= (float) config('services.tomtom.min_match_confidence', 0.8);
    }
}
