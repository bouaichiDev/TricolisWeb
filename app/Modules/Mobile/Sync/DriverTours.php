<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync;

use App\Modules\Tours\Models\Tour;
use Illuminate\Database\Eloquent\Builder;

/**
 * Les tournées d'un chauffeur : celles dont il est le chauffeur affecté,
 * encore actives, de la veille au lendemain. Servies entières à chaque fois,
 * comme au dépôt : une tournée réaffectée à un autre chauffeur sort de
 * l'appareil au changement suivant.
 */
final readonly class DriverTours
{
    public const int DAYS_AFTER = 1;

    public function __construct(private DepotTours $tours) {}

    /**
     * @return array{tours: list<array<string, mixed>>, tourStops: list<array<string, mixed>>, tourPackages: list<array<string, mixed>>}
     */
    public function snapshot(string $organizationId, string $driverId): array
    {
        $tours = $this->assigned(Tour::with(['driver:id,name', 'vehicle:id,registration_number']), $organizationId, $driverId)
            ->orderBy('tour_date')->orderBy('tour_number')->get();

        return [
            'tours' => $tours->map(static fn (Tour $tour): array => TourRows::tour($tour))->values()->all(),
            'tourStops' => StopRows::forTours($tours->pluck('id')->all()),
            'tourPackages' => $this->tours->lines($organizationId, null, $tours->pluck('id')->all()),
        ];
    }

    /**
     * Les tournées actives dont ce chauffeur est le chauffeur affecté.
     *
     * @param  Builder<Tour>  $tours
     * @return Builder<Tour>
     */
    public function assigned(Builder $tours, string $organizationId, string $driverId): Builder
    {
        return DepotTours::active($tours->where('organization_id', $organizationId)->where('driver_id', $driverId))
            ->where('tour_date', '<=', today()->addDays(self::DAYS_AFTER)->toDateString());
    }
}
