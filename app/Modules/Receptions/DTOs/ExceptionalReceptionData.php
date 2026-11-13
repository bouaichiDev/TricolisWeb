<?php

declare(strict_types=1);

namespace App\Modules\Receptions\DTOs;

/**
 * Une réception exceptionnelle à créer : client et dépôt existants, numéro
 * facultatif (généré sinon), arrivée prévue, motif, et le transport entrant
 * (matricule, chauffeur, transporteur ou fournisseur — champs legacy C4).
 */
final readonly class ExceptionalReceptionData
{
    /**
     * @param  array<string, string>|null  $transport
     */
    public function __construct(
        public string $customerId,
        public string $depotId,
        public ?string $externalNumber,
        public ?string $expectedAt,
        public string $reason,
        public ?array $transport,
    ) {}

    /**
     * @param  array<string, mixed>  $input
     */
    public static function fromArray(array $input): self
    {
        $transport = array_filter([
            'truckPlate' => self::text($input['incomingTransport']['truckPlate'] ?? null),
            'driverName' => self::text($input['incomingTransport']['driverName'] ?? null),
            'carrier' => self::text($input['incomingTransport']['carrier'] ?? null),
        ], static fn (?string $value): bool => $value !== null);

        return new self(
            (string) ($input['customerId'] ?? ''),
            (string) ($input['depotId'] ?? ''),
            self::text($input['externalNumber'] ?? null),
            self::text($input['expectedAt'] ?? null),
            (string) ($input['reason'] ?? ''),
            $transport === [] ? null : $transport,
        );
    }

    private static function text(mixed $value): ?string
    {
        $value = is_scalar($value) ? trim((string) $value) : '';

        return $value === '' ? null : $value;
    }
}
