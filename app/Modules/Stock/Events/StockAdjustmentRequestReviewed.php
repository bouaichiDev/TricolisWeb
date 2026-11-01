<?php

declare(strict_types=1);

namespace App\Modules\Stock\Events;

use App\Modules\Stock\Models\StockAdjustmentRequest;
use App\Shared\Support\AuditContext;
use Illuminate\Foundation\Events\Dispatchable;

/**
 * Une demande de correction vient d'être tranchée, dans la transaction de la décision. Le stock
 * ne sait rien de ce qui en dépend ; qui écoute peut différer sa suite après le commit.
 */
final readonly class StockAdjustmentRequestReviewed
{
    use Dispatchable;

    public function __construct(public StockAdjustmentRequest $request, public AuditContext $context) {}
}
