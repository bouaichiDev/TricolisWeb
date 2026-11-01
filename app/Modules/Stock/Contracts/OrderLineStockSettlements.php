<?php

declare(strict_types=1);

namespace App\Modules\Stock\Contracts;

/**
 * Ce qu'une correction approuvée a déjà sorti du solde pour des lignes de commande, hors de leur
 * confirmation. L'idempotence de `ConsumeOrderStock` (un mouvement de source « ligne de commande »)
 * ne le voit pas : sans cela, confirmer la commande retirerait la même marchandise une seconde fois.
 * Le stock ne sait pas d'où vient cette correction.
 */
interface OrderLineStockSettlements
{
    /**
     * @param  list<string>  $orderLineIds
     * @return array<string, string> orderLineId => quantité déjà sortie ; une ligne sans correction est absente
     */
    public function quantities(array $orderLineIds): array;
}
