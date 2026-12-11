<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync\Handlers;

use App\Modules\Mobile\Services\CurrentMobileContext;
use App\Modules\Mobile\Sync\OperationHandler;
use App\Modules\Mobile\Sync\OperationResult;
use App\Modules\Mobile\Sync\StopRows;
use App\Modules\Mobile\Sync\TourLines;
use App\Modules\Orders\Models\OrderService;
use App\Modules\Tours\Actions\CloseOrderService;
use Illuminate\Support\Facades\Validator;

/**
 * `tour.service.close` : l'issue d'un service planifié sur la tournée en
 * cours du chauffeur, à son arrêt atteint (effectué, échec, client absent…),
 * selon les transitions du référentiel.
 */
final readonly class CloseServiceHandler implements OperationHandler
{
    public function __construct(private TourLines $lines, private CloseOrderService $close) {}

    public function type(): string
    {
        return 'tour.service.close';
    }

    public function apply(array $operation, CurrentMobileContext $context): OperationResult
    {
        $data = Validator::make((array) ($operation['payload'] ?? []), [
            'tourId' => ['required', 'string', 'ulid'],
            'orderServiceId' => ['required', 'string', 'ulid'],
            'status' => ['required', 'string', 'max:32'],
            'reason' => ['nullable', 'string', 'max:500'],
        ])->validate();

        $tour = $this->lines->driverTour($context, $data['tourId'], $operation);
        $stop = $this->lines->reachedStop($tour, $data['orderServiceId']);
        $this->close->execute(OrderService::findOrFail($data['orderServiceId']), $data['status'], $data['reason'] ?? null,
            array_values((array) config('mobile.driver.service_outcomes')), $context->auditContext(), array_values((array) config('mobile.driver.service_final')));

        return OperationResult::accepted(StopRows::forTours([$tour->id], $stop->id)[0] ?? []);
    }
}
