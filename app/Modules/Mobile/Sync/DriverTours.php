<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync;

use App\Modules\Orders\Models\OrderServicePackage;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Services\TruckLines;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;

/**
 * Les tournées d'un chauffeur : celles dont il est le chauffeur affecté,
 * encore actives, de la veille au lendemain, et celles dont le retour reste à
 * faire (`ReturnTours`) : retour commencé et pas clos, à tout âge ; ou partie
 * dans la fenêtre avec des colis encore dans le camion. Ces dernières portent
 * `returnOnly: true` : on en décharge les colis, on n'y livre plus. Servies
 * entières à chaque fois, comme au dépôt : une tournée réaffectée à un autre
 * chauffeur sort de l'appareil au changement suivant.
 */
final readonly class DriverTours
{
    public const int DAYS_AFTER = 1;

    private const array WITH = ['driver:id,name', 'vehicle:id,registration_number', 'tourReturn'];

    public function __construct(private DriverLines $lines, private DriverActivities $activities) {}

    /**
     * Ses tournées, avec ses activités déclarées (service, pauses, attentes : `DriverActivities`).
     *
     * @return array{tours: list<array<string, mixed>>, tourStops: list<array<string, mixed>>, tourPackages: list<array<string, mixed>>, driverActivities: list<array<string, mixed>>}
     */
    public function snapshot(string $organizationId, string $driverId): array
    {
        $active = $this->assigned(Tour::with(self::WITH), $organizationId, $driverId)->get();
        $tours = $active->merge($this->returning($organizationId, $driverId, $active->modelKeys()))
            ->sortBy(static fn (Tour $tour): string => $tour->tour_date?->toDateString().'|'.$tour->tour_number)->values();

        return [
            'tours' => $tours->map(static fn (Tour $tour): array => [...TourRows::tour($tour), 'returnOnly' => ! $active->contains($tour)])->all(),
            'tourStops' => StopRows::forTours($tours->pluck('id')->all()),
            'tourPackages' => $this->lines->forTours($tours),
            'driverActivities' => $this->activities->snapshot($organizationId, $driverId),
        ];
    }

    /**
     * La tournée telle que le chauffeur la voit (réponse d'une opération).
     *
     * @return array<string, mixed>
     */
    public function row(Tour $tour, string $driverId): array
    {
        $active = $this->assigned(Tour::query(), $tour->organization_id, $driverId)->whereKey($tour->id)->exists();

        return [...TourRows::tour($tour), 'returnOnly' => ! $active];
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

    /**
     * Ses autres tournées dont le retour reste à faire : sans retour commencé,
     * seulement s'il reste des colis dans le camion.
     *
     * @param  list<string>  $except
     * @return Collection<int, Tour>
     */
    private function returning(string $organizationId, string $driverId, array $except): Collection
    {
        $tours = ReturnTours::toHandle(Tour::with(self::WITH)->where('organization_id', $organizationId)->where('driver_id', $driverId), false)
            ->whereNotIn('id', $except)->get();
        $on = TruckLines::lastLoadedOn($tours->whereNull('tourReturn')->values());
        $inTruck = OrderServicePackage::whereIn('id', array_keys($on))->whereIn('status', ReturnCodes::all()['returnable'])->pluck('id')
            ->map(static fn (string $line): string => $on[$line])->flip();

        return $tours->filter(static fn (Tour $tour): bool => $tour->tourReturn !== null || $inTruck->has($tour->id))->values();
    }
}
