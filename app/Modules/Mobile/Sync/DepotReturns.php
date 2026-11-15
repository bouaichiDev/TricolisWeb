<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync;

use App\Modules\Orders\Models\OrderServicePackage;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Models\TourReturnLine;
use App\Modules\Tours\Services\TourDeparture;
use App\Modules\Tours\Services\TruckCustody;
use App\Modules\Tours\Services\TruckLines;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Config;

/**
 * Les retours de tournée qu'un dépôt réceptionne (`tourReturns`, `ReturnTours`) :
 * ses tournées au retour commencé et pas clos, **quel que soit leur âge** ; ses
 * tournées parties dans les `mobile.returns.window_days` derniers jours, sans
 * retour commencé, s'il reste des colis dans le camion — annulées comprises si
 * elles étaient parties ; et ses retours clos dont un colis non retrouvé attend
 * encore sa confirmation, avec `reconciledAt` : on peut toujours le confirmer,
 * pas clore une seconde fois. Avant le départ, un colis chargé n'est pas un retour ; pas plus
 * que sur une tournée qui continue alors que seul un ancien chauffeur a rendu des colis
 * (`TourDeparture::truckNotExpected`). Y restent servis les colis rendus, et ceux restés chez le
 * chauffeur précédent (`TruckCustody`) : le dépôt est leur issue.
 *
 * Servis entiers à chaque fois, comme les tournées : l'appareil remplace sa
 * liste, un retour clos sans colis en attente en sort (l'historique reste au
 * back-office).
 */
final class DepotReturns
{
    private const array WITH = ['driver:id,name,user_id', 'vehicle:id,registration_number', 'tourReturn.lines.stockLocation:id,location_code'];

    private const array LINE_WITH = ['package:id,barcode', 'package.activeBarcodes:id,package_id,code', 'orderService:id,order_id', 'orderService.order:id,order_number,customer_id', 'orderService.order.customer:id,code,name'];

    /**
     * @return array{tourReturns: list<array<string, mixed>>}
     */
    public function snapshot(string $organizationId, string $depotId): array
    {
        $tours = ReturnTours::toHandle(Tour::with(self::WITH)->where('organization_id', $organizationId)->where('depot_id', $depotId), true)
            ->orderBy('tour_date')->orderBy('tour_number')->get();
        $lines = $this->lines($tours);
        $returnable = ReturnCodes::all()['returnable'];

        return ['tourReturns' => $tours->filter(static fn (Tour $tour): bool => $tour->tourReturn !== null
            || $lines->get($tour->id, collect())->contains(static fn (OrderServicePackage $line): bool => in_array($line->status, $returnable, true)))
            ->map(static fn (Tour $tour): array => ReturnRows::tour($tour, $lines->get($tour->id, collect())))->values()->all()];
    }

    /**
     * Le retour d'une tournée tel que l'appareil le voit (réponse d'une opération), clos ou non.
     *
     * @return array<string, mixed>
     */
    public function row(Tour $tour): array
    {
        $fresh = Tour::with(self::WITH)->findOrFail($tour->id);

        return ReturnRows::tour($fresh, $this->lines(collect([$fresh]))->get($fresh->id, collect()));
    }

    /**
     * Le retour d'une tournée avec ce seul colis (réponse d'une confirmation) : ni ses
     * autres colis, ni le calcul des lignes attendues.
     *
     * @return array<string, mixed>
     */
    public function rowOf(Tour $tour, OrderServicePackage $line): array
    {
        return ReturnRows::tour(Tour::with(self::WITH)->findOrFail($tour->id), collect([OrderServicePackage::with(self::LINE_WITH)->findOrFail($line->id)]));
    }

    /**
     * Par tournée, ses colis attendus ou revenus : chargés en dernier sur elle
     * et dans un état du retour (à décharger, déchargé, retourné), plus ceux
     * qui ont une ligne de son retour. Un colis livré n'est pas attendu.
     *
     * @param  Collection<int, Tour>  $tours
     * @return Collection<string, Collection<int, OrderServicePackage>>
     */
    private function lines(Collection $tours): Collection
    {
        if ($tours->isEmpty()) {
            return collect();
        }
        $codes = ReturnCodes::all();
        $states = [...$codes['returnable'], $codes['unloaded'], $codes['returned']];
        $on = TruckLines::lastLoadsOn($tours, $states);
        $scanned = collect(); // ligne de service => tournée dont le retour la porte
        foreach ($tours as $tour) {
            $tour->tourReturn?->lines->each(static fn (TourReturnLine $line) => $scanned->put($line->order_service_package_id, $tour->id));
        }
        $lines = collect(array_chunk(array_unique([...array_keys($on), ...$scanned->keys()->all()]), Config::integer('mobile.sync.id_chunk')))
            ->flatMap(static fn (array $ids) => OrderServicePackage::with(self::LINE_WITH)
                ->whereIn('id', $ids)->get()->all());

        $expected = static function (OrderServicePackage $line, Tour $tour) use ($on, $states): bool {
            $load = $on[$line->id] ?? null;

            return $load !== null && $load->new_values['tourId'] === $tour->id && in_array($line->status, $states, true)
                && (! TourDeparture::truckNotExpected($tour, $tour->tourReturn) || TruckCustody::stranded($load, $tour));
        };

        return $tours->mapWithKeys(static fn (Tour $tour): array => [$tour->id => $lines->filter(static fn (OrderServicePackage $line): bool => $scanned->get($line->id) === $tour->id || $expected($line, $tour))->values()]);
    }
}
