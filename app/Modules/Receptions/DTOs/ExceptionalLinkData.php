<?php

declare(strict_types=1);

namespace App\Modules\Receptions\DTOs;

/**
 * Un colis existant à associer à une réception hors import, éventuellement à une
 * ligne de sa commande (`orderLineId`, `quantity`). `receptionExceptionId` : le
 * colis inconnu signalé que l'association résout.
 */
final readonly class ExceptionalLinkData
{
    public function __construct(
        public string $packageBarcode,
        public string $reason,
        public ?string $orderLineId = null,
        public ?float $quantity = null,
        public ?string $receptionExceptionId = null,
    ) {}

    /**
     * @param  array<string, mixed>  $input
     */
    public static function fromArray(array $input): self
    {
        $text = static fn (mixed $value): ?string => is_scalar($value) && trim((string) $value) !== '' ? trim((string) $value) : null;

        return new self(
            trim((string) ($input['packageBarcode'] ?? '')),
            (string) ($input['reason'] ?? ''),
            $text($input['orderLineId'] ?? null),
            isset($input['quantity']) ? (float) $input['quantity'] : null,
            $text($input['receptionExceptionId'] ?? null),
        );
    }
}
