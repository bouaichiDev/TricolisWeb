<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync;

use App\Modules\Orders\Models\OrderServicePackage;
use App\Modules\Stock\Models\StockLocation;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Models\TourReturnLine;
use App\Modules\Tours\Services\LastLoads;
use App\Modules\Tours\Services\TruckCustody;
use App\Modules\Tours\Services\TruckLines;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Collection;

/**
 * Les lignes servies au chauffeur (`tourPackages`) : celles des services actifs
 * de ses tournées (`DepotTours`), plus celles **chargées en dernier sur une de
 * ces tournées** dont le service y a été replanifié ailleurs, et qui sont dans
 * un état du retour (à décharger, déchargé, retourné) : physiquement dans ce
 * camion, le serveur les attend à la fin du déchargement. Celles-là portent
 * `replanned: true` et un arrêt vide. Une ligne active sur une autre tournée
 * servie au même chauffeur n'est pas répétée : la ligne active fait foi.
 *
 * L'état et le motif du déchargement (`unloadCondition`, `unloadReason`) sont
 * servis tant que le colis est revenu ; un colis rechargé repart sans eux.
 * `custody` dit d'un colis chargé par le chauffeur précédent ce qu'il en est (`TruckCustody`) :
 * `transfer`, même camion, à scanner pour le reprendre ; `stranded`, resté chez lui, à ne pas compter.
 */
final readonly class DriverLines
{
    public function __construct(private DepotTours $tours) {}

    /**
     * @param  Collection<int, Tour>  $tours
     * @return list<array<string, mixed>>
     */
    public function forTours(Collection $tours, ?string $lineId = null): array
    {
        if ($tours->isEmpty()) {
            return [];
        }
        $active = $this->tours->lines($tours->first()->organization_id, null, $tours->pluck('id')->all(), $lineId);
        $rows = [...$active, ...self::replanned($tours, array_column($active, 'id'), $lineId)];

        return self::withCustody(self::withUnload($rows, $tours->pluck('id')->all()), $tours);
    }

    /**
     * La ligne telle que le chauffeur la voit (réponse d'une opération). Une
     * ligne visée n'est jamais sans réponse : hors de ce que sert l'instantané
     * (replanifiée puis livrée, rechargée ailleurs), elle est rendue pour ce
     * qu'elle est, en conflit notamment, l'appareil montrant l'état actuel.
     *
     * @return array<string, mixed>
     */
    public function row(Tour $tour, string $lineId): array
    {
        $tours = collect([$tour]);

        return $this->forTours($tours, $lineId)[0]
            ?? self::withCustody(self::withUnload(self::rows(self::query()->whereKey($lineId)->get(), [$lineId => $tour->id], $tours), [$tour->id]), $tours)[0] ?? [];
    }

    /**
     * @param  Collection<int, Tour>  $tours
     * @param  list<string>  $served  les lignes déjà servies comme actives
     * @return list<array<string, mixed>>
     */
    private static function replanned(Collection $tours, array $served, ?string $lineId): array
    {
        $codes = ReturnCodes::all();
        $states = [...$codes['returnable'], $codes['unloaded'], $codes['returned']];
        // Pour une seule ligne (réponse d'une opération), son dernier chargement suffit : pas tous ceux de la tournée.
        $loaded = $lineId === null ? TruckLines::lastLoadedOn($tours, $states) : array_intersect(array_filter(TruckLines::loadedOn([$lineId])), $tours->pluck('id')->all());
        $on = array_diff_key($loaded, array_flip($served));
        if ($on === []) {
            return [];
        }

        return self::rows(self::query()->whereIn('id', array_keys($on))->whereIn('status', $states)->get(), $on, $tours);
    }

    /**
     * @return Builder<OrderServicePackage>
     */
    private static function query(): Builder
    {
        return OrderServicePackage::with(['package', 'orderService.service:id,name', 'orderService.order:id,order_number,customer_id', 'orderService.order.customer:id,code,name']);
    }

    /**
     * @param  Collection<int, OrderServicePackage>  $lines
     * @param  array<string, string>  $on  ligne => tournée
     * @param  Collection<int, Tour>  $tours
     * @return list<array<string, mixed>>
     */
    private static function rows(Collection $lines, array $on, Collection $tours): array
    {
        $locations = StockLocation::whereIn('id', $lines->map(static fn (OrderServicePackage $line): ?string => $line->package?->current_stock_location_id)->filter()->unique())
            ->get(['id', 'location_code', 'depot_id'])->keyBy('id');
        $byId = $tours->keyBy('id');

        return $lines->map(static function (OrderServicePackage $line) use ($on, $byId, $locations): array {
            $tour = $byId->get($on[$line->id]);
            $location = $locations->get((string) $line->package?->current_stock_location_id);

            return TourRows::replannedLine($line, (string) $tour?->id, $location !== null && $location->depot_id === $tour?->depot_id ? $location->location_code : null);
        })->values()->all();
    }

    /**
     * @param  list<array<string, mixed>>  $rows
     * @param  Collection<int, Tour>  $tours
     * @return list<array<string, mixed>>
     */
    private static function withCustody(array $rows, Collection $tours): array
    {
        $loaded = (string) config('mobile.driver.loading.loaded');
        $loads = LastLoads::of(array_column(array_filter($rows, static fn (array $row): bool => $row['preparation'] === $loaded), 'id'));
        $byId = $tours->keyBy('id');

        return array_map(static function (array $row) use ($loads, $byId): array {
            $load = $loads[$row['id']] ?? null;
            $tour = $byId->get($row['tourId']);
            $previous = $load !== null && $tour !== null && ($load->new_values['tourId'] ?? null) === $tour->id && $load->user_id !== null && $load->user_id !== $tour->driver?->user_id;

            return [...$row, 'custody' => $previous ? (TruckCustody::stranded($load, $tour) ? 'stranded' : 'transfer') : null];
        }, $rows);
    }

    /**
     * @param  list<array<string, mixed>>  $rows
     * @param  list<string>  $tourIds
     * @return list<array<string, mixed>>
     */
    private static function withUnload(array $rows, array $tourIds): array
    {
        $codes = ReturnCodes::all();
        $scans = TourReturnLine::with('tourReturn:id,tour_id')->whereIn('order_service_package_id', array_column($rows, 'id'))
            ->whereHas('tourReturn', static fn ($return) => $return->whereIn('tour_id', $tourIds))->get()
            ->keyBy(static fn (TourReturnLine $scan): string => $scan->tourReturn?->tour_id.'|'.$scan->order_service_package_id);

        return array_map(static function (array $row) use ($scans, $codes): array {
            $scan = in_array($row['preparation'], [$codes['unloaded'], $codes['returned']], true) ? $scans->get($row['tourId'].'|'.$row['id']) : null;

            return [...$row, 'unloadCondition' => $scan?->unload_condition, 'unloadReason' => $scan?->unload_reason];
        }, $rows);
    }
}
