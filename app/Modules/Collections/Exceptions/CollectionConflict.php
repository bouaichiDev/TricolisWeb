<?php

declare(strict_types=1);

namespace App\Modules\Collections\Exceptions;

use RuntimeException;

/**
 * Conflits métier d'un encaissement : 409 au back-office, `conflict` sur l'appareil. Jamais de montant plafonné en silence.
 */
final class CollectionConflict extends RuntimeException
{
    public static function exceedsRemaining(string $amount, string $remaining, string $currency): self
    {
        return new self("Ce montant ({$amount} {$currency}) dépasse le reste à encaisser ({$remaining} {$currency}) : rien n’a été enregistré.");
    }

    public static function belowDeclared(string $committed, string $currency): self
    {
        return new self("Le montant attendu ne peut pas passer sous ce qui est déjà déclaré ou validé ({$committed} {$currency}).");
    }

    public static function currencyLocked(): self
    {
        return new self('La devise ne se change plus : des montants déclarés ou validés sont dans la devise actuelle.');
    }

    public static function notReviewable(string $status, string $target): self
    {
        return new self("Une déclaration « {$status} » ne peut pas passer à « {$target} ».");
    }
}
