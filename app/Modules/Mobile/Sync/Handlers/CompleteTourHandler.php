<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync\Handlers;

use App\Modules\Mobile\Services\CurrentMobileContext;
use App\Modules\Mobile\Sync\DriverEventTime;
use App\Modules\Mobile\Sync\DriverTours;
use App\Modules\Mobile\Sync\OperationHandler;
use App\Modules\Mobile\Sync\OperationResult;
use App\Modules\Mobile\Sync\TourLines;
use App\Modules\Tours\Actions\CompleteDriverTour;
use Illuminate\Support\Facades\Validator;

/**
 * `tour.complete` : le chauffeur termine sa tournée, à l'heure de l'appareil si
 * elle est plausible (ni absente, ni en avance de plus de `clock_skew_minutes`) :
 * cette heure borne les gestes acceptés ensuite. Sa tournée (chauffeur affecté,
 * relu, quels que soient son statut et sa date : une clôture hors ligne n'est pas
 * perdue, et une clôture rejouée rend la tournée terminée sans erreur). La réponse
 * est la tournée telle que l'appareil la voit, avec son retour.
 */
final readonly class CompleteTourHandler implements OperationHandler
{
    public function __construct(private TourLines $lines, private DriverTours $tours, private CompleteDriverTour $complete) {}

    public function type(): string
    {
        return 'tour.complete';
    }

    public function apply(array $operation, CurrentMobileContext $context): OperationResult
    {
        $data = Validator::make((array) ($operation['payload'] ?? []), [
            'tourId' => ['required', 'string', 'ulid'],
            'reason' => ['nullable', 'string', 'max:500'],
            'acknowledgedAnomalies' => ['nullable', 'array', 'max:20'],
            'acknowledgedAnomalies.*' => ['string', 'max:40'],
        ])->validate();

        $tour = $this->lines->driverTourToClose($context, $data['tourId']);
        $device = DriverEventTime::of($operation);
        $endedAt = $device !== null && $device->lte(now()->addMinutes((int) config('mobile.driver.clock_skew_minutes'))) ? $device : now();
        $closed = $this->complete->execute($tour, $data['reason'] ?? null, $data['acknowledgedAnomalies'] ?? null, $endedAt, $context->auditContext());

        return OperationResult::accepted($this->tours->row($closed->load(['driver:id,name', 'vehicle:id,registration_number', 'tourReturn']), (string) $closed->driver_id));
    }
}
