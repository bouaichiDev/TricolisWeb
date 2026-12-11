<?php

declare(strict_types=1);

namespace App\Modules\DepotFlows\Queries;

use App\Modules\DepotFlows\Models\DepotTransfer;
use App\Modules\DepotFlows\Models\DepotTransferPackage;
use App\Modules\Packages\Models\PackageBarcode;
use App\Modules\Receptions\Actions\CheckReceptionPackage;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Query\Builder as QueryBuilder;
use Illuminate\Support\Facades\DB;

/**
 * Les transferts vus d'un dépôt : au départ (en préparation, ou expédiés depuis moins de sept jours), à l'arrivée
 * (expédiés, tant que leurs réceptions ne sont pas toutes closes). L'arrivée de chaque colis est lue dans la réception
 * générée (attendu, reçu, manquant, refusé, abîmé) : rien n'est recopié. Sert l'appareil et le back-office.
 */
final class DepotTransferRows
{
    public const int RECENT_DAYS = 7;

    /**
     * Les colis qu'un dépôt a expédiés et qui ne lui sont pas revenus depuis (par un transfert arrivé ensuite) : ils
     * ne sont plus à son stock, même encore liés à une de ses réceptions récentes.
     */
    public static function departed(string $depotId): QueryBuilder
    {
        return DB::table('depot_transfer_packages as out_line')->join('depot_transfers as out_transfer', 'out_transfer.id', '=', 'out_line.depot_transfer_id')
            ->where('out_line.status', DepotTransferPackage::SHIPPED)->where('out_transfer.status', DepotTransfer::SHIPPED)->where('out_transfer.from_depot_id', $depotId)
            ->whereNotExists(static fn (QueryBuilder $back) => $back->select(DB::raw(1))->from('depot_transfer_packages as back_line')
                ->join('depot_transfers as back_transfer', 'back_transfer.id', '=', 'back_line.depot_transfer_id')
                ->whereColumn('back_line.package_id', 'out_line.package_id')->where('back_line.status', DepotTransferPackage::SHIPPED)
                ->where('back_transfer.status', DepotTransfer::SHIPPED)->where('back_transfer.to_depot_id', $depotId)
                ->whereColumn('back_transfer.shipped_at', '>', 'out_transfer.shipped_at'))
            ->select('out_line.package_id');
    }

    /** @return list<array<string, mixed>> */
    public static function forDepot(string $organizationId, string $depotId): array
    {
        $transfers = DepotTransfer::with(['fromDepot:id,name', 'toDepot:id,name', 'receptions:id,status'])->where('organization_id', $organizationId)
            ->where(static fn (Builder $mine) => $mine->where(static fn (Builder $out) => $out->where('from_depot_id', $depotId)
                ->where(static fn (Builder $recent) => $recent->where('status', DepotTransfer::PREPARING)->orWhere('shipped_at', '>=', now()->subDays(self::RECENT_DAYS))))
                ->orWhere(static fn (Builder $in) => $in->where('to_depot_id', $depotId)->where('status', DepotTransfer::SHIPPED)
                    ->whereHas('receptions', static fn (Builder $open) => $open->whereNotIn('status', CheckReceptionPackage::CLOSED))))
            ->orderByDesc('created_at')->limit(200)->get();

        return self::rows($transfers->all(), $depotId);
    }

    /**
     * @param  list<DepotTransfer>  $transfers
     * @return list<array<string, mixed>>
     */
    public static function rows(array $transfers, ?string $depotId = null): array
    {
        $ids = array_map(static fn (DepotTransfer $transfer): string => $transfer->id, $transfers);
        $lines = DepotTransferPackage::with('package:id,barcode,current_stock_location_id')->whereIn('depot_transfer_id', $ids)
            ->where('status', '!=', DepotTransferPackage::REMOVED)->orderBy('id')->get()->groupBy('depot_transfer_id');
        $arrivals = DB::table('depot_transfer_receptions as link')->join('reception_packages as rp', 'rp.reception_id', '=', 'link.reception_id')
            ->whereIn('link.depot_transfer_id', $ids)->get(['link.depot_transfer_id', 'rp.package_id', 'rp.presence', 'rp.condition'])
            ->keyBy(static fn (object $row): string => $row->depot_transfer_id.':'.$row->package_id);
        $packageIds = $lines->flatten()->pluck('package_id');
        $aliases = PackageBarcode::whereIn('package_id', $packageIds)->where('status', PackageBarcode::ACTIVE)->get(['package_id', 'code'])->groupBy('package_id');
        $codes = DB::table('stock_locations')->whereIn('id', $lines->flatten()->pluck('from_location_id')->merge($lines->flatten()->pluck('package.current_stock_location_id'))->filter()->unique())->pluck('location_code', 'id');

        return array_map(static function (DepotTransfer $transfer) use ($lines, $arrivals, $aliases, $codes, $depotId): array {
            $closed = $transfer->receptions->isNotEmpty() && $transfer->receptions->every(static fn ($reception): bool => in_array($reception->status, CheckReceptionPackage::CLOSED, true));

            return [
                'id' => $transfer->id, 'reference' => $transfer->reference, 'status' => $transfer->status, 'received' => $closed,
                'direction' => $depotId === null ? null : ($transfer->from_depot_id === $depotId ? 'out' : 'in'),
                'fromDepotId' => $transfer->from_depot_id, 'fromDepotName' => $transfer->fromDepot?->name,
                'toDepotId' => $transfer->to_depot_id, 'toDepotName' => $transfer->toDepot?->name,
                'transport' => $transfer->transport_reference, 'remark' => $transfer->remark, 'shippedAt' => $transfer->shipped_at?->toIso8601String(),
                'createdAt' => $transfer->created_at?->toIso8601String(), 'receptionIds' => $transfer->receptions->modelKeys(), 'version' => $transfer->version,
                'lines' => $lines->get($transfer->id, collect())->map(static function (DepotTransferPackage $line) use ($transfer, $arrivals, $aliases, $codes): array {
                    $arrival = $arrivals->get($transfer->id.':'.$line->package_id);

                    return [
                        'id' => $line->id, 'packageId' => $line->package_id, 'barcode' => $line->package?->barcode,
                        'aliases' => $aliases->get($line->package_id, collect())->pluck('code')->all(), 'status' => $line->status,
                        'locationCode' => $codes->get((string) ($line->status === DepotTransferPackage::SHIPPED ? $line->from_location_id : ($line->package?->current_stock_location_id ?? $line->from_location_id))), 'loadedAt' => $line->loaded_at?->toIso8601String(),
                        'arrival' => $arrival === null ? null : ['presence' => $arrival->presence, 'condition' => $arrival->condition],
                    ];
                })->values()->all(),
            ];
        }, $transfers);
    }
}
