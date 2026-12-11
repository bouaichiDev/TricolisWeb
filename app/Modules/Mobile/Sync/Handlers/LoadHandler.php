<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync\Handlers;

use App\Modules\Mobile\Services\CurrentMobileContext;
use App\Modules\Mobile\Sync\DepotTours;
use App\Modules\Mobile\Sync\DriverEventTime;
use App\Modules\Mobile\Sync\OperationHandler;
use App\Modules\Mobile\Sync\OperationResult;
use App\Modules\Mobile\Sync\TourLines;
use App\Modules\Tours\Actions\LoadServicePackage;
use App\Modules\Tours\Exceptions\ServicePackageConflict;
use Illuminate\Support\Facades\Validator;

/**
 * `tour.package.load` : le chauffeur scanne un colis au chargement de son
 * camion, peut-être hors ligne. Sa tournée (chauffeur affecté, relu), un colis
 * d'un service encore actif de cette tournée, prêt — sinon conflit avec l'état
 * actuel, jamais d'écrasement. Son heure, si elle est plausible et l'écart d'horloge connu
 * (`DriverEventTime::provable`), dit s'il précède une anomalie ouverte depuis.
 */
final readonly class LoadHandler implements OperationHandler
{
    public function __construct(private TourLines $lines, private DepotTours $tours, private LoadServicePackage $load) {}

    public function type(): string
    {
        return 'tour.package.load';
    }

    public function apply(array $operation, CurrentMobileContext $context): OperationResult
    {
        $data = Validator::make((array) ($operation['payload'] ?? []), [
            'tourId' => ['required', 'string', 'ulid'],
            'servicePackageId' => ['required_without:packageBarcode', 'nullable', 'string', 'ulid'],
            'packageBarcode' => ['required_without:servicePackageId', 'nullable', 'string', 'max:128'],
        ])->validate();

        $tour = $this->lines->driverTour($context, $data['tourId']);
        $line = $this->lines->line($tour, $data['servicePackageId'] ?? null, $data['packageBarcode'] ?? null);
        $row = fn (): array => $this->tours->lines($tour->organization_id, null, [$tour->id], $line->id)[0] ?? [];

        try {
            $this->load->execute($line, $tour, (string) config('mobile.driver.loading.ready'), (string) config('mobile.driver.loading.loaded'), $context->auditContext(), DriverEventTime::provable($operation));
        } catch (ServicePackageConflict $conflict) {
            return OperationResult::conflict($row(), $conflict->getMessage());
        }

        return OperationResult::accepted($row());
    }
}
