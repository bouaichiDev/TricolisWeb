<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Dashboard;

use App\Modules\DepotFlows\Models\DepotTransfer;
use App\Modules\DepotFlows\Models\PackageInventory;
use App\Modules\Receptions\Actions\CheckReceptionPackage;
use App\Modules\Receptions\Models\ReceptionException;
use App\Modules\Receptions\Support\ExceptionCodes;
use Illuminate\Support\Facades\DB;

/**
 * Les flux de la finalisation du mobile dépôt, en état actuel : retraits attendus, transferts à expédier (en
 * préparation au départ) et à recevoir (expédiés vers ce dépôt, réception encore ouverte), inventaires en cours et
 * inventaires soumis dont les écarts attendent la décision d'un responsable.
 */
final readonly class FlowStats
{
    /** @return array{unknown: int, pickups: int, transfersToShip: int, transfersToReceive: int, inventories: int, inventoryGaps: int} */
    public function counts(string $organizationId, string $depotId): array
    {
        $codes = (array) config('depot.pickup.service_codes');
        $final = [...(array) config('mobile.driver.service_final'), ...(array) config('mobile.driver.completion.settled_services'), 'cancelled'];
        $inventories = DB::table('package_inventories')->where('organization_id', $organizationId)->where('depot_id', $depotId)
            ->selectRaw('sum(status = ?) as open, sum(status = ?) as submitted', [PackageInventory::OPEN, PackageInventory::SUBMITTED])->first();

        return [
            // Colis inconnus signalés à la réception (exceptions ouvertes) : ni fiche ni rapprochement encore.
            'unknown' => ReceptionException::where('organization_id', $organizationId)->where('status', ExceptionCodes::open())
                ->whereHas('reception', static fn ($reception) => $reception->where('depot_id', $depotId))->count(),
            'pickups' => $codes === [] ? 0 : DB::table('order_services as os')->join('services as s', 's.id', '=', 'os.service_id')->join('orders as o', 'o.id', '=', 'os.order_id')
                ->where('o.organization_id', $organizationId)->where('o.depot_id', $depotId)->whereIn('s.code', $codes)->whereNotIn('os.status', $final)
                ->whereExists(static fn ($open) => $open->select(DB::raw(1))->from('order_service_packages as l')->whereColumn('l.order_service_id', 'os.id')
                    ->whereNotIn('l.status', (array) config('mobile.depot.gone_statuses')))->count(),
            'transfersToShip' => DB::table('depot_transfers')->where('organization_id', $organizationId)->where('from_depot_id', $depotId)->where('status', DepotTransfer::PREPARING)->count(),
            'transfersToReceive' => DB::table('depot_transfers as t')->where('t.organization_id', $organizationId)->where('t.to_depot_id', $depotId)->where('t.status', DepotTransfer::SHIPPED)
                ->whereExists(static fn ($open) => $open->select(DB::raw(1))->from('depot_transfer_receptions as link')->join('receptions as r', 'r.id', '=', 'link.reception_id')
                    ->whereColumn('link.depot_transfer_id', 't.id')->whereNotIn('r.status', CheckReceptionPackage::CLOSED))->count(),
            'inventories' => (int) ($inventories->open ?? 0),
            'inventoryGaps' => (int) ($inventories->submitted ?? 0),
        ];
    }
}
