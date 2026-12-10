<?php

declare(strict_types=1);

namespace App\Modules\Tours\Services\Cost;

use App\Modules\Tours\Enums\TourStopStatus;
use App\Modules\Tours\Models\Tour;
use Illuminate\Support\Facades\DB;

/**
 * Chiffre d’affaires d’une tournée : prix client des prestations distinctes affectées (affectation active)
 * à ses arrêts non annulés. Seules les commandes dans la devise de l’organisation comptent.
 */
final class TourRevenue
{
    public const string FOREIGN_CURRENCY = 'Prestations en devise étrangère exclues du chiffre d’affaires.';

    /** @return array{revenue: ?string, foreignExcluded: bool} revenu à l’échelle 4, null si aucune prestation ne compte */
    public static function of(Tour $tour, string $currency): array
    {
        $rows = DB::table('order_services')
            ->join('orders', 'orders.id', '=', 'order_services.order_id')
            ->whereExists(function ($query) use ($tour): void {
                $query->select(DB::raw(1))->from('tour_stop_services')
                    ->join('tour_stops', 'tour_stops.id', '=', 'tour_stop_services.tour_stop_id')
                    ->whereColumn('tour_stop_services.order_service_id', 'order_services.id')
                    ->where('tour_stop_services.is_active_assignment', true)
                    ->where('tour_stops.tour_id', $tour->id)
                    ->where('tour_stops.status', '!=', TourStopStatus::CANCELLED->value);
            })
            ->groupBy('orders.currency_code')
            ->get(['orders.currency_code', DB::raw('SUM(order_services.customer_total_price) as total')]);

        $revenue = null;
        $foreign = false;
        foreach ($rows as $row) {
            if (strtoupper((string) $row->currency_code) === strtoupper($currency)) {
                $revenue = bcadd((string) $row->total, '0', CostMoney::SCALE);
            } else {
                $foreign = true;
            }
        }

        return ['revenue' => $revenue, 'foreignExcluded' => $foreign];
    }
}
