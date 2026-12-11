<?php

declare(strict_types=1);

namespace App\Modules\Drivers\DTOs;

/**
 * Création d'une équipe, avec ses membres.
 */
final readonly class TeamData
{
    /**
     * @param  list<array{driverId: string, role: string}>  $members
     */
    public function __construct(
        public string $code,
        public string $name,
        public string $status,
        public array $members = [],
    ) {}

    /**
     * @param  array<string, mixed>  $validated
     */
    public static function fromValidated(array $validated): self
    {
        return new self($validated['code'], $validated['name'], $validated['status'], $validated['members'] ?? []);
    }
}
