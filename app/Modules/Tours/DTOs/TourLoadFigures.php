<?php

declare(strict_types=1);

namespace App\Modules\Tours\DTOs;

use App\Modules\Tours\Services\TourLoad;

/**
 * La charge d'une tournée, telle que {@see TourLoad} la calcule.
 *
 * Un total incomplet (un colis sans mesure) est un minimum. La charge restante
 * est ce qui est encore à bord après livraisons et déchargements.
 */
final readonly class TourLoadFigures
{
    public function __construct(
        public float $weight,
        public float $volume,
        public int $packages,
        public bool $weightComplete,
        public bool $volumeComplete,
        public float $remainingWeight,
        public float $remainingVolume,
        public int $remainingPackages,
    ) {}

    public static function empty(): self
    {
        return new self(0.0, 0.0, 0, true, true, 0.0, 0.0, 0);
    }

    /**
     * Forme servie (API, carte mobile). Un total nul est inconnu : `null`, jamais 0.
     *
     * @return array{weightKg: ?float, weightComplete: bool, volumeM3: ?float, volumeComplete: bool, packageCount: int, remaining: array{weightKg: ?float, volumeM3: ?float, packages: int}}
     */
    public function toArray(): array
    {
        return [
            'weightKg' => self::known($this->weight),
            'weightComplete' => $this->weightComplete,
            'volumeM3' => self::known($this->volume),
            'volumeComplete' => $this->volumeComplete,
            'packageCount' => $this->packages,
            'remaining' => [
                'weightKg' => self::known($this->remainingWeight),
                'volumeM3' => self::known($this->remainingVolume),
                'packages' => $this->remainingPackages,
            ],
        ];
    }

    private static function known(float $value): ?float
    {
        return $value > 0 ? $value : null;
    }
}
