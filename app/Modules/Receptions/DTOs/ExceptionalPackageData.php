<?php

declare(strict_types=1);

namespace App\Modules\Receptions\DTOs;

/**
 * Un colis physique sans fiche, à créer dans une commande existante du client
 * de la réception. `receptionExceptionId` : le colis inconnu signalé qu'il résout.
 */
final readonly class ExceptionalPackageData
{
    public function __construct(
        public string $orderId,
        public string $barcode,
        public string $reason,
        public ?string $description = null,
        public ?string $reference = null,
        public ?float $weight = null,
        public ?string $receptionExceptionId = null,
    ) {}

    /**
     * @param  array<string, mixed>  $input
     */
    public static function fromArray(array $input): self
    {
        $text = static fn (mixed $value): ?string => is_scalar($value) && trim((string) $value) !== '' ? trim((string) $value) : null;

        return new self(
            (string) ($input['orderId'] ?? ''),
            trim((string) ($input['barcode'] ?? '')),
            (string) ($input['reason'] ?? ''),
            $text($input['description'] ?? null),
            $text($input['reference'] ?? null),
            isset($input['weight']) ? (float) $input['weight'] : null,
            $text($input['receptionExceptionId'] ?? null),
        );
    }
}
