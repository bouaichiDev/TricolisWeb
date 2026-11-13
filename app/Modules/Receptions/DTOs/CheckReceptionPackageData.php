<?php

declare(strict_types=1);

namespace App\Modules\Receptions\DTOs;

use App\Modules\Receptions\Enums\ReceptionCondition;
use App\Modules\Receptions\Enums\ReceptionPresence;

/**
 * Le constat d'un colis : par son code-barres (scan) ou par son lien.
 *
 * `expectedVersion` est la version que l'agent avait sous les yeux : si le
 * serveur a changé depuis, le constat est refusé en conflit. `entryMode` : comment
 * le code a été saisi (douchette, caméra, clavier), reporté à l'audit. `causeCode` :
 * la cause codée d'un dommage (`receptions.damage_causes`), reportée à l'audit et à l'anomalie.
 */
final readonly class CheckReceptionPackageData
{
    public function __construct(
        public ?string $packageBarcode,
        public ?string $receptionPackageId,
        public ReceptionPresence $presence,
        public ReceptionCondition $condition,
        public ?string $comment = null,
        public ?int $expectedVersion = null,
        public ?string $entryMode = null,
        public ?string $causeCode = null,
    ) {}

    /**
     * @param  array<string, mixed>  $data
     */
    public static function fromArray(array $data): self
    {
        $comment = isset($data['comment']) ? trim((string) $data['comment']) : null;

        return new self(
            packageBarcode: isset($data['packageBarcode']) ? trim((string) $data['packageBarcode']) : null,
            receptionPackageId: $data['receptionPackageId'] ?? null,
            presence: ReceptionPresence::from((string) $data['presence']),
            condition: ReceptionCondition::from((string) ($data['condition'] ?? ReceptionCondition::UNKNOWN->value)),
            comment: $comment === '' ? null : $comment,
            expectedVersion: isset($data['expectedVersion']) ? (int) $data['expectedVersion'] : null,
            entryMode: isset($data['entryMode']) ? (string) $data['entryMode'] : null,
            causeCode: isset($data['causeCode']) && $data['causeCode'] !== '' ? (string) $data['causeCode'] : null,
        );
    }
}
