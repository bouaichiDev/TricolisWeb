<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync\Handlers;

use App\Modules\Mobile\Services\CurrentMobileContext;
use App\Modules\Orders\Models\OrderService;
use App\Modules\Tours\Models\TourStop;
use Carbon\CarbonInterface;

/** `tour.service.end` : fin d'une prestation démarrée, quantités et motif. Voir `ServiceStartHandler`. */
final readonly class ServiceEndHandler extends ServiceStartHandler
{
    public function type(): string
    {
        return 'tour.service.end';
    }

    protected function run(OrderService $service, TourStop $stop, ?CarbonInterface $at, array $data, CurrentMobileContext $context): void
    {
        $this->execute->end($service, $stop, $at, [
            'quantityDone' => $data['quantityDone'] ?? null, 'quantityNotDone' => $data['quantityNotDone'] ?? null, 'reason' => $data['reason'] ?? null,
        ], $context->auditContext());
    }
}
