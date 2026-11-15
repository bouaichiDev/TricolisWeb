<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync;

use App\Modules\DepotFlows\Models\DepotTransferPackage;
use App\Modules\Orders\Models\OrderServicePackage;
use App\Modules\PackageAnomalies\Models\PackageAnomaly;
use App\Modules\Packages\Models\Package;
use App\Modules\Receptions\Models\ReceptionPackage;
use App\Modules\Stock\Models\StockLocation;
use App\Modules\Tours\Enums\TourStatus;
use App\Modules\Tours\Models\TourReturn;
use App\Modules\Tours\Models\TourReturnLine;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Collection;

/**
 * Les colis qui ne sont pas au stock d'un dépôt, quel que soit leur emplacement
 * enregistré. Un colis n'y est pas :
 *
 * - livré (`mobile.depot.gone_statuses`), pour de bon ;
 * - dans un camion (`in_truck_statuses`) tant que sa tournée est active, ou que
 *   le retour de cette tournée reste ouvert. Une tournée terminée ou annulée
 *   **sans retour** rend ses colis au stock (le portail fournisseur en dépend) ;
 * - déchargé (`mobile.returns.unloaded`) : sur le quai, pas encore confirmé ;
 * - non retrouvé : sa ligne de retour reste à confirmer alors que le retour est
 *   clos, et il n'a pas bougé depuis. Il revient à sa confirmation (« retourné »).
 */
final class DepotStockAway
{
    /**
     * @return Builder<OrderServicePackage>
     */
    public static function packages(): Builder
    {
        $active = array_map(static fn (TourStatus $status): string => $status->value, [TourStatus::PLANNED, TourStatus::CONFIRMED, TourStatus::IN_PROGRESS]);
        $codes = ReturnCodes::all();

        return OrderServicePackage::select('package_id')->where(static fn (Builder $line) => $line->whereIn('status', self::codes('gone_statuses'))
            ->orWhere('status', $codes['unloaded'])
            ->orWhere(static fn (Builder $truck) => $truck->whereIn('status', self::codes('in_truck_statuses'))
                ->whereHas('orderService.tourStopServices', static fn (Builder $planned) => $planned->where('is_active_assignment', true)
                    ->whereHas('tourStop.tour', static fn (Builder $tour) => $tour->whereIn('status', $active)
                        ->orWhereHas('tourReturn', static fn (Builder $return) => $return->whereNull('reconciled_at')))))
            ->orWhere(static fn (Builder $lost) => $lost->whereIn('status', $codes['returnable'])->whereIn('id', TourReturnLine::select('order_service_package_id')
                ->whereNull('confirmed_at')->whereHas('tourReturn', static fn (Builder $return) => $return->whereNotNull('reconciled_at')))));
    }

    /**
     * Les colis de ce dépôt (rangés à un de ses emplacements, ou d'une de ses
     * réceptions) qui ont pu le quitter depuis `since` : ligne passée dans un
     * état hors stock, ligne de retour touchée, anomalie ouverte ou décidée, ou retour
     * commencé sur une tournée dont ils sont encore dans le camion. L'appelant retire
     * ceux qui y sont encore ; le reste devient une tombstone.
     *
     * @return Collection<int, string>
     */
    public static function leftSince(string $organizationId, string $depotId, CarbonImmutable $since): Collection
    {
        $mine = Package::select('id')->whereHas('order', static fn (Builder $order) => $order->where('organization_id', $organizationId))
            ->where(static fn (Builder $here) => $here->whereIn('current_stock_location_id', StockLocation::select('id')->where('depot_id', $depotId))
                ->orWhereIn('id', ReceptionPackage::select('package_id')->whereHas('reception', static fn (Builder $reception) => $reception->where('depot_id', $depotId))));
        $codes = ReturnCodes::all();

        return OrderServicePackage::whereIn('status', [...self::codes('gone_statuses'), ...self::codes('in_truck_statuses'), $codes['unloaded']])
            ->where('updated_at', '>=', $since)->whereIn('package_id', $mine)->pluck('package_id')
            ->merge(TourReturnLine::where('updated_at', '>=', $since)->whereIn('package_id', $mine)->pluck('package_id'))
            ->merge(PackageAnomaly::where('updated_at', '>=', $since)->whereIn('package_id', $mine)->pluck('package_id'))
            ->merge(DepotTransferPackage::where('status', DepotTransferPackage::SHIPPED)->where('updated_at', '>=', $since)->whereIn('package_id', $mine)->pluck('package_id'))
            ->merge(OrderServicePackage::whereIn('status', self::codes('in_truck_statuses'))->whereIn('package_id', $mine)
                ->whereHas('orderService.tourStopServices', static fn (Builder $planned) => $planned->where('is_active_assignment', true)
                    ->whereHas('tourStop', static fn (Builder $stop) => $stop->whereIn('tour_id', TourReturn::select('tour_id')->where('updated_at', '>=', $since))))
                ->pluck('package_id'))
            ->values();
    }

    /** @return list<string> */
    private static function codes(string $key): array
    {
        return array_values((array) config("mobile.depot.{$key}"));
    }
}
