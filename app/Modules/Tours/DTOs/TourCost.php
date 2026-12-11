<?php

declare(strict_types=1);

namespace App\Modules\Tours\DTOs;

/**
 * Coût et marge estimés d’une tournée. Les montants sont des chaînes à 2 décimales, dans la devise de l’organisation.
 *
 * @phpstan-type Line array{resourceType: string, resourceId: string, costType: string, quantity: ?string, rate: string, amount: ?string}
 */
final readonly class TourCost
{
    /**
     * @param  list<Line>  $lines
     * @param  list<string>  $warnings
     */
    public function __construct(
        public string $total,
        public string $currency,
        public ?string $revenue,
        public ?string $margin,
        public array $lines,
        public array $warnings,
    ) {}
}
