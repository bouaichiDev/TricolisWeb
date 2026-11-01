<?php

declare(strict_types=1);

namespace App\Modules\Stock\Contracts;

use App\Modules\Stock\Models\StockAdjustmentRequest;

/**
 * Ce qui a déposé une demande, quand ce n'est pas le client : le transporteur le lit pour trancher.
 * Le texte de la demande reste neutre, le portail le montre au client ; cette origine ne s'y sert pas.
 */
interface StockAdjustmentRequestOrigin
{
    /**
     * @return array<string, mixed>|null
     */
    public function of(StockAdjustmentRequest $request): ?array;
}
