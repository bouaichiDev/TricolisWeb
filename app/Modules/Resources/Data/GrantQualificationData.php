<?php

declare(strict_types=1);

namespace App\Modules\Resources\Data;

/** Données d'attribution d'une aptitude à une ressource. */
final readonly class GrantQualificationData
{
    public function __construct(
        public string $qualificationId,
        public ?int $level = null,
        public int|float|string|null $value = null,
        public ?string $validFrom = null,
        public ?string $validTo = null,
    ) {}

    /** @param  array<string, mixed>  $validated */
    public static function fromValidated(array $validated): self
    {
        return new self(
            $validated['qualificationId'],
            $validated['level'] ?? null,
            $validated['value'] ?? null,
            $validated['validFrom'] ?? null,
            $validated['validTo'] ?? null,
        );
    }
}
