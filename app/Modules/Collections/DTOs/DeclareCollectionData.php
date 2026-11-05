<?php

declare(strict_types=1);

namespace App\Modules\Collections\DTOs;

use Carbon\CarbonInterface;

/** Une déclaration venue de l'appareil, déjà validée dans sa forme : `amount` est une chaîne à au plus deux décimales. */
final readonly class DeclareCollectionData
{
    public function __construct(
        public string $orderServiceId,
        public string $amount,
        public string $method,
        public ?string $reference,
        public ?string $currency,
        public string $operationId,
        public ?string $driverId,
        public ?CarbonInterface $declaredAtDevice,
    ) {}
}
