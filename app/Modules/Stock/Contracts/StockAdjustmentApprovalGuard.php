<?php

declare(strict_types=1);

namespace App\Modules\Stock\Contracts;

use App\Modules\Stock\Exceptions\StockConflict;
use App\Modules\Stock\Models\StockAdjustmentRequest;

/**
 * Le dernier mot avant d'approuver une demande, sous verrou du solde : qui connaît son origine peut
 * la refuser sans que rien ne soit écrit. Une demande ordinaire n'a pas d'objection.
 */
interface StockAdjustmentApprovalGuard
{
    /**
     * @param  string  $currentQuantity  la quantité actuelle, sur le périmètre de `displayed_quantity`
     *
     * @throws StockConflict
     */
    public function assertApprovable(StockAdjustmentRequest $request, string $currentQuantity): void;
}
