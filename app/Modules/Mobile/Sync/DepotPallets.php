<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync;

use App\Modules\Pallets\Models\Pallet;
use Illuminate\Support\Facades\DB;

/**
 * Les palettes actives d'un dépôt, servies entières à chaque passage (une palette démontée en sort) : référence,
 * emplacement, colis portés, poids et volume cumulés. Un plafond n'est signalé que s'il est réglé
 * (`depot.pallets.max_weight_kg`, `max_volume_m3`) ; sans réglage, aucun dépassement n'est inventé.
 */
final class DepotPallets
{
    /** @return list<array<string, mixed>> */
    public function snapshot(string $depotId): array
    {
        $pallets = Pallet::with('location:id,location_code')->where('depot_id', $depotId)->where('status', Pallet::ACTIVE)->orderBy('reference')->get();
        $content = DB::table('pallet_packages as link')->join('packages as package', 'package.id', '=', 'link.package_id')
            ->whereIn('link.pallet_id', $pallets->pluck('id'))->orderBy('package.barcode')
            ->get(['link.pallet_id', 'package.id', 'package.weight', 'package.volume'])->groupBy('pallet_id');

        return $pallets->map(static fn (Pallet $pallet): array => self::row($pallet, $content->get($pallet->id, collect())->all()))->values()->all();
    }

    /**
     * @param  list<object{id: string, weight: mixed, volume: mixed}>  $packages
     * @return array<string, mixed>
     */
    public static function row(Pallet $pallet, array $packages): array
    {
        $weight = round(array_sum(array_map(static fn (object $package): float => (float) $package->weight, $packages)), 3);
        $volume = round(array_sum(array_map(static fn (object $package): float => (float) $package->volume, $packages)), 4);
        $maxWeight = config('depot.pallets.max_weight_kg');
        $maxVolume = config('depot.pallets.max_volume_m3');

        return [
            'id' => $pallet->id, 'reference' => $pallet->reference, 'depotId' => $pallet->depot_id, 'status' => $pallet->status,
            'locationId' => $pallet->stock_location_id, 'locationCode' => $pallet->location?->location_code,
            'packageIds' => array_map(static fn (object $package): string => $package->id, $packages),
            'weight' => $weight, 'volume' => $volume,
            'overWeight' => is_numeric($maxWeight) && $weight > (float) $maxWeight,
            'overVolume' => is_numeric($maxVolume) && $volume > (float) $maxVolume,
            'version' => $pallet->version,
        ];
    }

    /** Une palette telle que l'appareil la voit (réponse d'une opération). @return array<string, mixed> */
    public function one(Pallet $pallet): array
    {
        $packages = DB::table('pallet_packages as link')->join('packages as package', 'package.id', '=', 'link.package_id')
            ->where('link.pallet_id', $pallet->id)->orderBy('package.barcode')->get(['package.id', 'package.weight', 'package.volume'])->all();

        return self::row($pallet->loadMissing('location:id,location_code'), $packages);
    }
}
