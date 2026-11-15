<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Dashboard;

use App\Modules\Mobile\Sync\DepotStock;
use App\Modules\Pallets\Models\Pallet;
use Illuminate\Support\Facades\DB;

/**
 * État actuel du stock du dépôt : colis présents (même règle que le stock servi à l'appareil), placés ou non ;
 * palettes actives, placées ou non. La capacité des emplacements n'est pas modélisée : aucun taux d'occupation.
 */
final readonly class StorageStats
{
    public function __construct(private DepotStock $stock) {}

    /** @return array<string, int> */
    public function compute(string $organizationId, string $depotId): array
    {
        $packages = $this->stock->atDepot($organizationId, $depotId)->toBase()
            ->selectRaw('count(*) as total, sum(current_stock_location_id is null) as unplaced')->first();
        $pallets = DB::table('pallets')->where('depot_id', $depotId)->where('status', Pallet::ACTIVE)
            ->selectRaw('count(*) as total, sum(stock_location_id is null) as unplaced')->first();
        $total = (int) ($packages->total ?? 0);
        $unplaced = (int) ($packages->unplaced ?? 0);

        return [
            'packagesInStock' => $total, 'packagesUnplaced' => $unplaced, 'packagesPlaced' => $total - $unplaced,
            'pallets' => (int) ($pallets->total ?? 0), 'palletsUnplaced' => (int) ($pallets->unplaced ?? 0),
        ];
    }
}
