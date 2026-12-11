<?php

declare(strict_types=1);

namespace App\Modules\Collections\Services;

use App\Modules\Collections\Models\CollectionDeclaration;
use App\Modules\Collections\Models\OrderServiceCollection;
use App\Shared\Support\Money;

/**
 * Les montants d'un encaissement, en chaînes à deux décimales (`Money`) : attendu, déclaré (à valider), validé, et reste,
 * jamais négatif : attendu − validé − déclaré. Le refusé est rendu pour mémoire, il ne compte jamais. Réglé : seul le validé couvre l'attendu, un déclaré n'y suffit jamais.
 */
final readonly class CollectionTotals
{
    private function __construct(
        public string $expected, public string $declared, public string $validated, public string $rejected, public string $remaining, public bool $settled,
    ) {}

    public static function of(OrderServiceCollection $collection): self
    {
        $codes = (array) config('collections.declaration_statuses');
        $sum = static fn (string $code): string => Money::sum($collection->declarations
            ->filter(static fn (CollectionDeclaration $declaration): bool => $declaration->status === $codes[$code])
            ->map(static fn (CollectionDeclaration $declaration): string => (string) $declaration->amount));

        $expected = Money::round((string) $collection->expected_amount);
        $declared = $sum('declared');
        $validated = $sum('validated');
        $left = Money::round(Money::subtract(Money::subtract($expected, $validated), $declared));

        return new self($expected, $declared, $validated, $sum('rejected'), bccomp($left, '0', 2) > 0 ? $left : '0.00', bccomp($validated, $expected, 2) >= 0);
    }

    /** Ce qui est déjà engagé : déclaré ou validé. */
    public function committed(): string
    {
        return Money::round(Money::add($this->declared, $this->validated));
    }
}
