<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync;

use App\Modules\Agencies\Models\DepotDock;
use App\Modules\Tours\Enums\TourStatus;
use App\Modules\Tours\Models\Tour;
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
     * @return array{tours: list<array<string, mixed>>, tourPackages: list<array<string, mixed>>, depotDocks: list<array<string, string>>}
     */
    public function snapshot(string $organizationId, string $depotId): array
    {
        $tours = $this->preparable(Tour::with(['driver:id,name', 'vehicle:id,registration_number', 'preparation.dock']), $organizationId, $depotId)
            ->orderBy('tour_date')->orderBy('tour_number')->get();

        return [
            'tours' => $tours->map(static fn (Tour $tour): array => TourRows::tour($tour))->values()->all(),
            'tourPackages' => $this->lines($organizationId, $depotId, $tours->pluck('id')->all()),
            // Les quais actifs du dépôt, proposés à la fin de préparation (écart 9) : liste entière.
            'depotDocks' => DepotDock::active()->where('depot_id', $depotId)->orderBy('code')->get(['id', 'depot_id', 'code', 'name'])
                ->map(static fn (DepotDock $dock): array => ['id' => $dock->id, 'depotId' => $dock->depot_id, 'code' => $dock->code, 'name' => $dock->name])->values()->all(),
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
     * Une seule jointure, sans modèles : 5 000 lignes coûtaient vingt requêtes et 20 000 modèles, soit 6 s à chaque passage.
     *
     * @param  list<string>  $tourIds
     * @return list<array<string, mixed>>
     */
    public function lines(string $organizationId, ?string $depotId, array $tourIds, ?string $lineId = null): array
    {
        $rows = DB::table('tour_stop_services as planned')
            ->join('tour_stops as stop', 'stop.id', '=', 'planned.tour_stop_id')->join('tours as tour', 'tour.id', '=', 'stop.tour_id')
            ->join('order_services as service', 'service.id', '=', 'planned.order_service_id')->join('order_service_packages as line', 'line.order_service_id', '=', 'service.id')
            ->leftJoin('packages as package', 'package.id', '=', 'line.package_id')->leftJoin('stock_locations as location', 'location.id', '=', 'package.current_stock_location_id')
            ->leftJoin('addresses as address', 'address.id', '=', 'stop.address_id')->leftJoin('services as catalog', 'catalog.id', '=', 'service.service_id')
            ->leftJoin('orders as parcel_order', 'parcel_order.id', '=', 'service.order_id')->leftJoin('customers as customer', 'customer.id', '=', 'parcel_order.customer_id')
            ->where('planned.is_active_assignment', true)->whereIn('stop.tour_id', $tourIds)->when($lineId !== null, static fn ($query) => $query->where('line.id', $lineId))
            ->orderBy('stop.sequence')->orderBy('planned.sequence_within_stop')->orderBy('line.package_id')
            ->get(TourRows::LINE_COLUMNS);

        $tours = $depotId === null ? [] : $this->toursByPackage($organizationId, $depotId, $rows->pluck('package_id')->unique()->values()->all());

        // Codes alternatifs actifs : le chauffeur et le préparateur scannent aussi le code externe, hors ligne compris.
        $aliases = DB::table('package_barcodes')->whereIn('package_id', $rows->pluck('package_id')->filter()->unique()->values())->where('status', 'active')
            ->get(['package_id', 'code'])->groupBy('package_id')->map(static fn ($codes) => $codes->pluck('code')->values()->all());

        return $rows->map(static function (object $row) use ($tours, $aliases): array {
            $line = TourRows::line($row, self::alsoOn($tours[$row->package_id] ?? [], $row->tour_id));
            $line['package']['aliases'] = $aliases->get($row->package_id, []);

            return $line;
        })->all();
    }

    /**
     * Les numéros des autres tournées de ce colis, sans répétition.
     *
     * @param  array<string, string>  $tours  tournée => numéro
     * @return list<string>
     */
    private static function alsoOn(array $tours, string $tourId): array
    {
        unset($tours[$tourId]);
        $numbers = array_values(array_unique($tours));
        sort($numbers);

        return $numbers;
    }

    /**
     * @param  list<string>  $packageIds
     * @return array<string, array<string, string>> colis => tournée => numéro
     */
    private function toursByPackage(string $organizationId, string $depotId, array $packageIds): array
    {
        $tours = [];
        foreach ($this->toursOf($organizationId, $depotId, $packageIds) as $row) {
            $tours[$row->package_id][$row->tour_id] = $row->tour_number;
        }

        return $tours;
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
}
