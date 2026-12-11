<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync\Handlers;

use App\Modules\Mobile\Services\CurrentMobileContext;
use App\Modules\Mobile\Sync\DriverEventTime;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Models\TourStop;
use Carbon\CarbonInterface;

/** `tour.stop.skip` : un arrêt passé, toujours avec un motif. Voir `StopHandler`. */
final readonly class StopSkipHandler extends StopHandler
{
    public function type(): string
    {
        return 'tour.stop.skip';
    }

    protected function rules(): array
    {
        return ['reason' => ['required', 'string', 'max:500']];
    }

    protected function advance(Tour $tour, string $stopId, CarbonInterface $at, array $data, CurrentMobileContext $context): TourStop
    {
        return $this->advance->skip($tour, $stopId, (string) $data['reason'], $context->auditContext(), DriverEventTime::closed($tour));
    }
}
