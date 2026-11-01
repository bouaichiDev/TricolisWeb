<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync\Handlers;

use App\Modules\Mobile\Actions\LinkMobileMedia;
use App\Modules\Mobile\Services\CurrentMobileContext;
use App\Modules\Mobile\Sync\ApplyOperations;
use App\Modules\Mobile\Sync\OperationHandler;
use App\Modules\Mobile\Sync\OperationResult;
use App\Modules\Mobile\Sync\StopRows;
use App\Modules\Mobile\Sync\TourLines;
use App\Modules\Orders\Models\OrderService;
use App\Modules\Tours\Actions\ExecuteService;
use App\Modules\Tours\Models\TourStop;
use Carbon\CarbonInterface;
use Illuminate\Support\Facades\Validator;

/**
 * `tour.service.start` et `tour.service.end` : début et fin d'une prestation à
 * son arrêt atteint, aux heures de l'appareil (plausibles). Un seul handler
 * par type ; `ServiceEndHandler` en hérite.
 */
readonly class ServiceStartHandler implements OperationHandler
{
    public function __construct(protected TourLines $lines, protected ExecuteService $execute, protected LinkMobileMedia $media) {}

    public function type(): string
    {
        return 'tour.service.start';
    }

    public function apply(array $operation, CurrentMobileContext $context): OperationResult
    {
        $data = Validator::make((array) ($operation['payload'] ?? []), [
            'tourId' => ['required', 'string', 'ulid'], 'orderServiceId' => ['required', 'string', 'ulid'],
            'quantityDone' => ['nullable', 'numeric', 'min:0'], 'quantityNotDone' => ['nullable', 'numeric', 'min:0'], 'reason' => ['nullable', 'string', 'max:500'],
            'items' => ['array', 'max:200'], 'items.*.orderLineId' => ['required', 'string', 'ulid'], 'items.*.reason' => ['nullable', 'string', 'max:500'],
            'items.*.done' => ['nullable', 'numeric', 'min:0'], 'items.*.notDone' => ['nullable', 'numeric', 'min:0'],
            'items.*.missing' => ['nullable', 'numeric', 'min:0'], 'items.*.damaged' => ['nullable', 'numeric', 'min:0'],
            'photoSha256s' => ['array', 'max:5'], 'photoSha256s.*' => ['string', 'size:64'],
        ])->validate();

        $tour = $this->lines->driverTour($context, $data['tourId'], $operation);
        $stop = $this->lines->reachedStop($tour, $data['orderServiceId']);
        $service = OrderService::findOrFail($data['orderServiceId']);
        $at = ApplyOperations::deviceTime($operation['occurredAtDevice'] ?? null);
        $this->run($service, $stop, $at, $data, $context);

        return OperationResult::accepted(StopRows::forTours([$tour->id], $stop->id)[0] ?? []);
    }

    /**
     * @param  array<string, mixed>  $data
     */
    protected function run(OrderService $service, TourStop $stop, ?CarbonInterface $at, array $data, CurrentMobileContext $context): void
    {
        $this->execute->start($service, $stop, $at, (string) config('mobile.driver.service_started'),
            array_values((array) config('mobile.driver.service_final')), $context->auditContext());
    }
}
