<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync\Handlers;

use App\Modules\Mobile\Services\CurrentMobileContext;
use App\Modules\Mobile\Sync\DriverEventTime;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Models\TourStop;
use Carbon\CarbonInterface;

/** `tour.stop.complete` : voir `StopHandler`. */
final readonly class StopCompleteHandler extends StopHandler
{
    public function type(): string
    {
        return 'tour.stop.complete';
    }

    protected function advance(Tour $tour, string $stopId, CarbonInterface $at, array $data, CurrentMobileContext $context): TourStop
    {
        return $this->advance->complete($tour, $stopId, $at, $context->auditContext(), DriverEventTime::closed($tour));
    }
}
