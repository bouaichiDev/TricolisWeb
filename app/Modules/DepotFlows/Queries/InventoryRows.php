<?php

declare(strict_types=1);

namespace App\Modules\DepotFlows\Queries;

use App\Modules\DepotFlows\Models\PackageInventory;
use App\Modules\DepotFlows\Models\PackageInventoryLine;
use App\Modules\Packages\Models\PackageBarcode;
use Illuminate\Support\Facades\DB;

/**
 * Les inventaires d'un dépôt servis à l'appareil : en cours ou soumis, avec la liste attendue figée (codes associés
 * compris, pour reconnaître un scan hors ligne) et le nombre de scans reçus. Une session décidée en sort.
 */
final class InventoryRows
{
    /** @return list<array<string, mixed>> */
    public static function forDepot(string $organizationId, string $depotId): array
    {
        $sessions = PackageInventory::with('location:id,location_code')->where('organization_id', $organizationId)->where('depot_id', $depotId)
            ->whereIn('status', [PackageInventory::OPEN, PackageInventory::SUBMITTED])->orderByDesc('started_at')->limit(20)->get();

        return $sessions->map(static fn (PackageInventory $session): array => self::row($session))->values()->all();
    }

    /** @return array<string, mixed> */
    public static function row(PackageInventory $session, bool $withLines = true): array
    {
        $lines = $withLines ? PackageInventoryLine::with(['package:id,barcode', 'expectedLocation:id,location_code'])->where('package_inventory_id', $session->id)->get() : collect();
        $aliases = PackageBarcode::whereIn('package_id', $lines->pluck('package_id'))->where('status', PackageBarcode::ACTIVE)->get(['package_id', 'code'])->groupBy('package_id');

        return [
            'id' => $session->id, 'reference' => $session->reference, 'depotId' => $session->depot_id, 'scope' => $session->scope, 'zoneCode' => $session->zone_code,
            'locationId' => $session->stock_location_id, 'locationCode' => $session->location?->location_code, 'status' => $session->status,
            'startedAt' => $session->started_at?->toIso8601String(), 'submittedAt' => $session->submitted_at?->toIso8601String(),
            'decidedAt' => $session->decided_at?->toIso8601String(), 'decisionNote' => $session->decision_note, 'version' => $session->version,
            'scanCount' => DB::table('package_inventory_scans')->where('package_inventory_id', $session->id)->count(),
            'expected' => $lines->map(static fn (PackageInventoryLine $line): array => [
                'packageId' => $line->package_id, 'barcode' => $line->package?->barcode, 'aliases' => $aliases->get($line->package_id, collect())->pluck('code')->all(),
                'expectedLocationId' => $line->expected_location_id, 'expectedLocationCode' => $line->expectedLocation?->location_code,
            ])->values()->all(),
        ];
    }
}
