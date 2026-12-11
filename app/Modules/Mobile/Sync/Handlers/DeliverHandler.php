<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync\Handlers;

use App\Modules\Mobile\Services\CurrentMobileContext;
use App\Modules\Mobile\Sync\DepotTours;
use App\Modules\Mobile\Sync\OperationHandler;
use App\Modules\Mobile\Sync\OperationResult;
use App\Modules\Mobile\Sync\TourLines;
use App\Modules\Tours\Actions\DeliverServicePackage;
use App\Modules\Tours\Exceptions\ServicePackageConflict;
use Illuminate\Support\Facades\Validator;

/**
 * `tour.package.deliver` : livré, refusé ou non livré, colis par colis, à un
 * arrêt atteint de la tournée en cours du chauffeur affecté.
 */
final readonly class DeliverHandler implements OperationHandler
{
    public function __construct(private TourLines $lines, private DepotTours $tours, private DeliverServicePackage $deliver) {}

    public function type(): string
    {
        return 'tour.package.deliver';
    }

    public function apply(array $operation, CurrentMobileContext $context): OperationResult
    {
        $data = Validator::make((array) ($operation['payload'] ?? []), [
            'tourId' => ['required', 'string', 'ulid'],
            'servicePackageId' => ['required_without:packageBarcode', 'nullable', 'string', 'ulid'],
            'packageBarcode' => ['required_without:servicePackageId', 'nullable', 'string', 'max:128'],
            'status' => ['required', 'string', 'max:32'],
            'reason' => ['nullable', 'string', 'max:500'],
        ])->validate();

        $tour = $this->lines->driverTour($context, $data['tourId'], $operation);
        $line = $this->lines->line($tour, $data['servicePackageId'] ?? null, $data['packageBarcode'] ?? null);
        $stop = $this->lines->reachedStop($tour, $line->order_service_id);
        $row = fn (): array => $this->tours->lines($tour->organization_id, null, [$tour->id], $line->id)[0] ?? [];

        try {
            $this->deliver->execute($line, $stop, $data['status'], $data['reason'] ?? null, (string) config('mobile.driver.loading.loaded'),
                array_values((array) config('mobile.driver.delivery.outcomes')), $context->auditContext());
        } catch (ServicePackageConflict $conflict) {
            return OperationResult::conflict($row(), $conflict->getMessage());
        }

        return OperationResult::accepted($row());
    }
}
