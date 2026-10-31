<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync;

use App\Modules\Orders\Models\OrderServicePackage;
use App\Modules\Stock\Models\StockLocation;
use App\Modules\Tours\Enums\TourStatus;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Models\TourStopService;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Les tournées qu'un dépôt prépare : les siennes, de la veille au
 * surlendemain, encore à préparer. Une tournée porte la liste complète de ses
 * lignes — un colis d'un service **actif** de la tournée — : seuls les colis
 * des services planifiés, jamais toute la commande.
 *
 * Ni les tournées, ni leurs arrêts, ni leurs services n'ont d'horodatage :
 * les tournées de la fenêtre sont servies entières à chaque fois, l'appareil
 * remplace sa liste (une tournée modifiée pendant une coupure arrive à jour).
 */
final class DepotTours
{
    public const int DAYS_BEFORE = 1;

    public const int DAYS_AFTER = 2;

    /**
     * @return array{tours: list<array<string, mixed>>, tourPackages: list<array<string, mixed>>}
     */
    public function snapshot(string $organizationId, string $depotId): array
    {
        $tours = $this->preparable(Tour::with(['driver:id,name', 'vehicle:id,registration_number']), $organizationId, $depotId)
            ->where('tour_date', '<=', today()->addDays(self::DAYS_AFTER)->toDateString())
            ->orderBy('tour_date')->orderBy('tour_number')->get();

        return [
            'tours' => $tours->map(static fn (Tour $tour): array => TourRows::tour($tour))->values()->all(),
            'tourPackages' => $this->lines($organizationId, $depotId, $tours->pluck('id')->all()),
        ];
    }

    /**
     * Une ligne d'une tournée telle que l'appareil la voit (réponse d'une opération).
     *
     * @return array<string, mixed>|null
     */
    public function line(string $organizationId, string $depotId, string $tourId, string $lineId): ?array
    {
        return collect($this->lines($organizationId, $depotId, [$tourId]))->firstWhere('id', $lineId);
    }

    /**
     * Une tournée de ce dépôt encore à préparer (pour une opération).
     */
    public function find(string $organizationId, string $depotId, string $tourId): ?Tour
    {
        return $this->preparable(Tour::query(), $organizationId, $depotId)->whereKey($tourId)->first();
    }

    /**
     * Les tournées de ce dépôt encore à préparer, depuis la veille.
     *
     * @param  Builder<Tour>  $tours
     * @return Builder<Tour>
     */
    public function preparable(Builder $tours, string $organizationId, string $depotId): Builder
    {
        return $tours->where('organization_id', $organizationId)->where('depot_id', $depotId)
            ->whereIn('status', array_map(static fn (TourStatus $status): string => $status->value, [TourStatus::PLANNED, TourStatus::CONFIRMED, TourStatus::IN_PROGRESS]))
            ->where('tour_date', '>=', today()->subDays(self::DAYS_BEFORE)->toDateString());
    }

    /**
     * @param  list<string>  $tourIds
     * @return list<array<string, mixed>>
     */
    private function lines(string $organizationId, string $depotId, array $tourIds): array
    {
        $planned = TourStopService::with([
            'tourStop.address:id,name,city', 'orderService.service:id,name', 'orderService.order:id,order_number,customer_id',
            'orderService.order.customer:id,code,name', 'orderService.servicePackages.package',
        ])->where('is_active_assignment', true)->whereHas('tourStop', static fn (Builder $stop) => $stop->whereIn('tour_id', $tourIds))->get()
            ->sortBy([static fn (TourStopService $a, TourStopService $b): int => [$a->tourStop?->sequence, $a->sequence_within_stop] <=> [$b->tourStop?->sequence, $b->sequence_within_stop]]);

        $lines = $planned->flatMap(static fn (TourStopService $service): Collection => $service->orderService?->servicePackages->map(static fn (OrderServicePackage $line): array => [$line, $service]) ?? collect());
        $packageIds = $lines->map(static fn (array $pair): string => $pair[0]->package_id)->unique()->values()->all();
        $codes = StockLocation::whereIn('id', $lines->map(static fn (array $pair): ?string => $pair[0]->package?->current_stock_location_id)->filter()->unique())->pluck('location_code', 'id');
        $tours = $this->toursOf($organizationId, $depotId, $packageIds);

        return $lines->map(static function (array $pair) use ($codes, $tours): array {
            [$line, $service] = $pair;
            $alsoOn = $tours->where('package_id', $line->package_id)->where('tour_id', '!=', $service->tourStop?->tour_id)->pluck('tour_number')->unique()->sort()->values()->all();

            return TourRows::line($line, $service, $codes->get((string) $line->package?->current_stock_location_id), $alsoOn);
        })->values()->all();
    }

    /**
     * Pour ces colis, les tournées de ce dépôt encore à préparer où un service actif les porte.
     *
     * @param  list<string>  $packageIds
     * @return Collection<int, object{package_id: string, tour_id: string, tour_number: string}>
     */
    private function toursOf(string $organizationId, string $depotId, array $packageIds): Collection
    {
        $tourIds = $this->preparable(Tour::query(), $organizationId, $depotId)->select('id');

        return DB::table('order_service_packages as line')
            ->join('tour_stop_services as planned', 'planned.order_service_id', '=', 'line.order_service_id')
            ->join('tour_stops as stop', 'stop.id', '=', 'planned.tour_stop_id')
            ->join('tours as tour', 'tour.id', '=', 'stop.tour_id')
            ->where('planned.is_active_assignment', true)->whereIn('line.package_id', $packageIds)->whereIn('tour.id', $tourIds)
            ->distinct()->get(['line.package_id', 'tour.id as tour_id', 'tour.tour_number']);
    }
}
