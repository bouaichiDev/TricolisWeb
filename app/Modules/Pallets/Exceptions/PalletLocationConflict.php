<?php

declare(strict_types=1);

namespace App\Modules\Pallets\Exceptions;

use App\Modules\Pallets\Models\Pallet;
use RuntimeException;

/** La palette a été déplacée par quelqu'un d'autre depuis ce que l'agent avait vu. */
final class PalletLocationConflict extends RuntimeException
{
    public function __construct(public readonly Pallet $current)
    {
        parent::__construct('Cette palette a déjà été déplacée : vérifiez son emplacement.');
    }
}
