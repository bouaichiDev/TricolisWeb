<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync;

use App\Modules\Orders\Models\OrderServicePackage;
use App\Modules\Packages\Models\Package;
use App\Modules\Stock\Models\StockLocation;
use App\Modules\Tours\Enums\TourStatus;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Models\TourStopService;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Config;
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
        return $this->lines($organizationId, $depotId, [$tourId], $lineId)[0] ?? null;
    }

    /**
     * Une tournée de ce dépôt encore à préparer (pour une opération).
     */
    public function find(string $organizationId, string $depotId, string $tourId): ?Tour
    {
        return $this->preparable(Tour::query(), $organizationId, $depotId)->whereKey($tourId)->first();
    }

    /**
     * Les tournées de ce dépôt encore à préparer, dans la fenêtre servie (de la
     * veille au surlendemain) : une opération hors fenêtre est refusée.
     *
     * @param  Builder<Tour>  $tours
     * @return Builder<Tour>
     */
    public function preparable(Builder $tours, string $organizationId, string $depotId): Builder
    {
        return self::active($tours->where('organization_id', $organizationId)->where('depot_id', $depotId))
            ->where('tour_date', '<=', today()->addDays(self::DAYS_AFTER)->toDateString());
    }

    /**
     * Les tournées encore actives (planifiées, confirmées, en cours), depuis la veille.
     *
     * @param  Builder<Tour>  $tours
     * @return Builder<Tour>
     */
    public static function active(Builder $tours): Builder
    {
        return $tours->whereIn('status', array_map(static fn (TourStatus $status): string => $status->value, [TourStatus::PLANNED, TourStatus::CONFIRMED, TourStatus::IN_PROGRESS]))
            ->where('tour_date', '>=', today()->subDays(self::DAYS_BEFORE)->toDateString());
    }

    /**
     * Les lignes de ces tournées (ou la seule ligne `$lineId`, pour la réponse
     * d'une opération) ; `alsoOn` seulement pour un dépôt (les autres tournées
     * de ce dépôt). L'emplacement n'est montré que s'il est du dépôt de la tournée.
     *
     * @param  list<string>  $tourIds
     * @return list<array<string, mixed>>
     */
    public function lines(string $organizationId, ?string $depotId, array $tourIds, ?string $lineId = null): array
    {
        $only = static fn ($query) => $query->when($lineId !== null, static fn ($line) => $line->whereKey($lineId));
        $planned = TourStopService::with([
            'tourStop.address:id,name,city', 'tourStop.tour:id,depot_id', 'orderService.service:id,name', 'orderService.order:id,order_number,customer_id',
            'orderService.order.customer:id,code,name', 'orderService.servicePackages' => $only,
        ])->where('is_active_assignment', true)->whereHas('tourStop', static fn (Builder $stop) => $stop->whereIn('tour_id', $tourIds))
            ->when($lineId !== null, static fn ($query) => $query->whereHas('orderService.servicePackages', static fn (Builder $line) => $line->whereKey($lineId)))->get()
            ->sortBy([static fn (TourStopService $a, TourStopService $b): int => [$a->tourStop?->sequence, $a->sequence_within_stop] <=> [$b->tourStop?->sequence, $b->sequence_within_stop]]);

        $lines = $planned->flatMap(static fn (TourStopService $service): Collection => $service->orderService?->servicePackages->map(static fn (OrderServicePackage $line): array => [$line, $service]) ?? collect());
        $packageIds = $lines->map(static fn (array $pair): string => $pair[0]->package_id)->unique()->values()->all();
        $packages = self::packages($packageIds);
        $lines->each(static fn (array $pair) => $pair[0]->setRelation('package', $packages->get($pair[0]->package_id)));
        $locations = StockLocation::whereIn('id', $lines->map(static fn (array $pair): ?string => $pair[0]->package?->current_stock_location_id)->filter()->unique())
            ->get(['id', 'location_code', 'depot_id'])->keyBy('id');
        $tours = ($depotId === null ? collect() : $this->toursOf($organizationId, $depotId, $packageIds))->groupBy('package_id');

        return $lines->map(static function (array $pair) use ($locations, $tours): array {
            [$line, $service] = $pair;
            $alsoOn = collect($tours->get($line->package_id, []))->where('tour_id', '!=', $service->tourStop?->tour_id)->pluck('tour_number')->unique()->sort()->values()->all();
            $location = $locations->get((string) $line->package?->current_stock_location_id);
            $code = $location !== null && $location->depot_id === $service->tourStop?->tour?->depot_id ? $location->location_code : null;

            return TourRows::line($line, $service, $code, $alsoOn);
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
        $tourIds = $this->preparable(Tour::query(), $organizationId, $depotId)->pluck('id')->all();

        // Les tournées d'abord (quelques dizaines) ; une longue liste de colis, l'appelant la filtre : plus rapide que de la lier.
        return DB::table('tours as tour')
            ->join('tour_stops as stop', 'stop.tour_id', '=', 'tour.id')
            ->join('tour_stop_services as planned', 'planned.tour_stop_id', '=', 'stop.id')
            ->join('order_service_packages as line', 'line.order_service_id', '=', 'planned.order_service_id')
            ->where('planned.is_active_assignment', true)->whereIn('tour.id', $tourIds)
            ->when(count($packageIds) <= Config::integer('mobile.sync.id_chunk'), static fn ($query) => $query->whereIn('line.package_id', $packageIds))
            ->distinct()->get(['line.package_id', 'tour.id as tour_id', 'tour.tour_number']);
    }

    /**
     * Les colis de ces lignes, par paquets (`mobile.sync.id_chunk`).
     *
     * @param  list<string>  $ids
     * @return Collection<string, Package>
     */
    private static function packages(array $ids): Collection
    {
        return collect(array_chunk($ids, Config::integer('mobile.sync.id_chunk')))->flatMap(static fn (array $chunk) => Package::whereKey($chunk)->get()->all())->keyBy('id');
    }
}
