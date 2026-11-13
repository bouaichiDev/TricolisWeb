<?php

declare(strict_types=1);

namespace App\Modules\Receptions\DTOs;

/**
 * Ce qui justifie une clôture exceptionnelle (colis non constatés) : le motif,
 * la signature de l'agent (document déjà rattaché à la réception), et ce que
 * l'appelant a vérifié de son côté — le droit `receptions.close_partial`, et si
 * la signature est exigée (l'application a un pavé, le back-office non).
 */
final readonly class CloseJustification
{
    public function __construct(
        public ?string $reason = null,
        public ?string $signatureDocumentId = null,
        public bool $partialAllowed = false,
        public bool $signatureRequired = false,
    ) {}

    public function trimmedReason(): ?string
    {
        $reason = $this->reason === null ? '' : trim($this->reason);

        return $reason === '' ? null : $reason;
    }
}
