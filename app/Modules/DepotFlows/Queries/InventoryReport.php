<?php

declare(strict_types=1);

namespace App\Modules\DepotFlows\Queries;

use App\Modules\DepotFlows\Models\PackageInventory;
use App\Modules\DepotFlows\Models\PackageInventoryLine;
use App\Modules\DepotFlows\Models\PackageInventoryScan;
use App\Modules\Mobile\Sync\DepotStock;
use App\Modules\Mobile\Sync\DepotStockAway;
use Illuminate\Support\Facades\DB;

/**
 * Les écarts d'une session d'inventaire, calculés à la lecture (rien n'est recopié, rien n'est corrigé) :
 * - trouvé : attendu et scanné à son emplacement (ou sans emplacement dit) ;
 * - mal rangé : attendu, scanné seulement ailleurs que son emplacement enregistré ;
 * - manquant : attendu, jamais scanné ;
 * - inattendu : scanné sans être attendu, avec pourquoi — code inconnu ou ambigu, déjà sorti (livré, dans un camion),
 *   en transfert vers un autre dépôt, au dépôt hors périmètre, ou ailleurs (autre dépôt, jamais reçu) ;
 * - doublons : scans répétés d'un même colis (gardés, comptés une fois).
 */
final readonly class InventoryReport
{
    public function __construct(private DepotStock $stock) {}

    /** @return array<string, mixed> */
    public function for(PackageInventory $inventory): array
    {
        $lines = PackageInventoryLine::with(['package:id,barcode', 'expectedLocation:id,location_code'])->where('package_inventory_id', $inventory->id)->get()->keyBy('package_id');
        $scans = PackageInventoryScan::with(['package:id,barcode', 'location:id,location_code'])->where('package_inventory_id', $inventory->id)->orderBy('scanned_at')->get();
        $byPackage = $scans->whereNotNull('package_id')->groupBy('package_id');
        $found = $misplaced = $missing = $unexpected = [];

        foreach ($lines as $packageId => $line) {
            $seen = $byPackage->get($packageId);
            $row = ['packageId' => $packageId, 'barcode' => $line->package?->barcode, 'expectedLocation' => $line->expectedLocation?->location_code];
            if ($seen === null) {
                $missing[] = $row;
            } elseif ($line->expected_location_id !== null && $seen->whereNotNull('stock_location_id')->isNotEmpty()
                && $seen->where('stock_location_id', $line->expected_location_id)->isEmpty()) {
                $misplaced[] = [...$row, 'scannedLocation' => $seen->last()?->location?->location_code];
            } else {
                $found[] = $row;
            }
        }

        $extra = $byPackage->keys()->diff($lines->keys())->values();
        $reasons = $this->reasons($inventory, $extra->all());
        foreach ($extra as $packageId) {
            $scan = $byPackage->get($packageId)->last();
            $unexpected[] = ['packageId' => $packageId, 'code' => $scan->code, 'barcode' => $scan->package?->barcode, 'scannedLocation' => $scan->location?->location_code, 'reason' => $reasons[$packageId]];
        }
        foreach ($scans->whereNull('package_id')->unique('code') as $scan) {
            $unexpected[] = ['packageId' => null, 'code' => $scan->code, 'barcode' => null, 'scannedLocation' => $scan->location?->location_code, 'reason' => 'unknown_code'];
        }
        $duplicates = $byPackage->filter(static fn ($group) => $group->count() > 1)->map(static fn ($group, $id) => ['packageId' => $id, 'barcode' => $group->first()->package?->barcode, 'scans' => $group->count()])->values()->all();

        return [
            'counts' => ['expected' => $lines->count(), 'scanned' => $scans->count(), 'found' => count($found), 'misplaced' => count($misplaced),
                'missing' => count($missing), 'unexpected' => count($unexpected), 'duplicates' => count($duplicates)],
            'found' => $found, 'misplaced' => $misplaced, 'missing' => $missing, 'unexpected' => $unexpected, 'duplicates' => $duplicates,
        ];
    }

    /**
     * @param  list<string>  $packageIds
     * @return array<string, string>
     */
    private function reasons(PackageInventory $inventory, array $packageIds): array
    {
        if ($packageIds === []) {
            return [];
        }
        $away = DepotStockAway::packages()->whereIn('package_id', $packageIds)->pluck('package_id')->flip();
        $transfer = DB::table('depot_transfer_packages as line')->join('depot_transfers as transfer', 'transfer.id', '=', 'line.depot_transfer_id')
            ->whereIn('line.package_id', $packageIds)->where('transfer.status', 'shipped')->where('line.status', 'shipped')->where('transfer.from_depot_id', $inventory->depot_id)
            ->pluck('line.package_id')->flip();
        $here = $this->stock->atDepot($inventory->organization_id, $inventory->depot_id)->whereIn('id', $packageIds)->pluck('id')->flip();

        return collect($packageIds)->mapWithKeys(static fn (string $id): array => [$id => match (true) {
            $away->has($id) => 'already_out',
            $transfer->has($id) => 'in_transfer',
            $here->has($id) => 'outside_scope',
            default => 'elsewhere',
        }])->all();
    }
}
