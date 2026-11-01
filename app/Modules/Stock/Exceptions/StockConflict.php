<?php

declare(strict_types=1);

namespace App\Modules\Stock\Exceptions;

use RuntimeException;

/**
 * Conflits métier du stock, traduits en 409 par les contrôleurs.
 */
final class StockConflict extends RuntimeException
{
    public static function insufficientAvailability(string $available, string $requested): self
    {
        return new self("Stock disponible insuffisant : {$available} disponible, {$requested} demandé.");
    }

    public static function insufficientQuantity(): self
    {
        return new self('Le mouvement rendrait la quantité négative.');
    }

    public static function insufficientReservation(): self
    {
        return new self('La quantité réservée ne peut pas devenir négative.');
    }

    public static function reservedExceedsQuantity(): self
    {
        return new self('La quantité réservée ne peut pas dépasser la quantité en stock.');
    }

    public static function alreadyReleased(): self
    {
        return new self('Cette réservation est déjà libérée.');
    }

    public static function itemInUse(): self
    {
        return new self('Impossible de supprimer un article qui porte du stock, un mouvement ou une réservation.');
    }

    /** Une demande de correction attend déjà sur cet article, à cet emplacement. */
    public static function adjustmentAlreadyPending(): self
    {
        return new self('Une demande de correction est déjà en attente pour cet article.');
    }

    /** Une demande tranchée ne se rejoue pas : ni double validation, ni revirement. */
    public static function adjustmentAlreadyReviewed(): self
    {
        return new self('Cette demande de correction a déjà été traitée.');
    }

    /** Une demande à cible figée dont le solde a bougé : l'appliquer retirerait autre chose que prévu. */
    public static function movedSinceRequest(): self
    {
        return new self('Le stock a bougé depuis la demande : rejetez puis régularisez de nouveau.');
    }

    /** Un module refuse l'approbation d'une demande dont il connaît l'origine. */
    public static function approvalRefused(string $reason): self
    {
        return new self($reason);
    }

    public static function locationInUse(): self
    {
        return new self('Impossible de supprimer un emplacement qui porte des enfants, du stock ou une réservation active.');
    }
}
