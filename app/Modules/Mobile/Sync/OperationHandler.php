<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync;

use App\Modules\Mobile\Services\CurrentMobileContext;

/**
 * Applique un type d'opération venu d'un appareil.
 *
 * Appelé dans une transaction ouverte par `ApplyOperations`. Le gestionnaire
 * revérifie lui-même périmètre, statut courant et transition au moment de
 * l'application — l'opération a pu être écrite hors ligne il y a des heures —
 * et passe par les Actions métier. Il ne fait confiance à aucun identifiant
 * reçu.
 */
interface OperationHandler
{
    public function type(): string;

    /**
     * @param  array{operationId: string, type: string, target?: array{type?: string, id?: string}|null, payload?: array<string, mixed>, occurredAtDevice?: string|null, entityVersion?: int|null}  $operation
     */
    public function apply(array $operation, CurrentMobileContext $context): OperationResult;
}
