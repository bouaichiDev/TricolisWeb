<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync\Handlers;

use App\Modules\Mobile\Services\CurrentMobileContext;
use App\Modules\Mobile\Sync\ApplyOperations;
use App\Modules\Mobile\Sync\OperationHandler;
use App\Modules\Mobile\Sync\OperationResult;
use App\Modules\Mobile\Sync\StopRows;
use App\Modules\Mobile\Sync\TourLines;
use App\Modules\Tours\Actions\AdvanceTourStop;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Models\TourStop;
use Carbon\CarbonInterface;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;

/**
 * Avancer un arrêt depuis l'application (`tour.stop.arrive`, `.complete`,
 * `.skip`) : tournée du chauffeur affecté (relue), verrouillée, puis le cycle
 * encadré d'`AdvanceTourStop`, aux heures de l'appareil (plausibles, sinon
 * celle du serveur). Chaque type est une petite sous-classe.
 */
abstract readonly class StopHandler implements OperationHandler
{
    public function __construct(private TourLines $lines, protected AdvanceTourStop $advance) {}

    /**
     * @param  array<string, mixed>  $data
     */
    abstract protected function advance(Tour $tour, string $stopId, CarbonInterface $at, array $data, CurrentMobileContext $context): TourStop;

    /**
     * @return array<string, mixed>
     */
    protected function rules(): array
    {
        return [];
    }

    public function apply(array $operation, CurrentMobileContext $context): OperationResult
    {
        $data = Validator::make((array) ($operation['payload'] ?? []), [
            'tourId' => ['required', 'string', 'ulid'], 'stopId' => ['required', 'string', 'ulid'], ...$this->rules(),
        ])->validate();

        $tour = $this->lines->driverTour($context, $data['tourId'], $operation);
        $at = (ApplyOperations::deviceTime($operation['occurredAtDevice'] ?? null) ?? now())->utc();

        return DB::transaction(function () use ($tour, $data, $at, $context): OperationResult {
            $locked = Tour::whereKey($tour->id)->lockForUpdate()->firstOrFail();
            $stop = $this->advance($locked, $data['stopId'], $at, $data, $context);

            return OperationResult::accepted(StopRows::forTours([$locked->id], $stop->id)[0] ?? []);
        });
    }
}
