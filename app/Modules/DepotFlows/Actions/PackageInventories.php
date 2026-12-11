<?php

declare(strict_types=1);

namespace App\Modules\DepotFlows\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\DepotFlows\Models\PackageInventory;
use App\Modules\DepotFlows\Models\PackageInventoryLine;
use App\Modules\DepotFlows\Models\PackageInventoryScan;
use App\Modules\Mobile\Sync\DepotStock;
use App\Modules\Packages\Models\Package;
use App\Modules\Stock\Models\StockLocation;
use App\Shared\Support\AuditContext;
use Carbon\CarbonInterface;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Inventaire des colis (objectif 6). Ouvrir fige la liste attendue (colis au stock du dépôt dans le périmètre : dépôt,
 * zone ou emplacement et ses enfants) ; scanner garde chaque scan tel quel (doublons compris, code inconnu compris) ;
 * soumettre fige les scans ; décider (valider ou rejeter, `inventory.validate`) clôt la session avec une note.
 * **Aucune de ces étapes ne modifie le stock** : un colis non scanné n'est jamais sorti ni déplacé d'office.
 */
final readonly class PackageInventories
{
    public const array SCOPES = ['depot', 'zone', 'location'];

    public function __construct(private DepotStock $stock, private WriteAuditLog $audit) {}

    public function open(string $id, string $depotId, string $scope, ?string $zone, ?string $locationId, AuditContext $context): PackageInventory
    {
        $existing = PackageInventory::where('organization_id', $context->organizationId)->find($id);
        if ($existing !== null) {
            return $existing;
        }
        $locations = $this->locations($depotId, $scope, $zone, $locationId);
        $busy = PackageInventory::where('depot_id', $depotId)->whereIn('status', [PackageInventory::OPEN, PackageInventory::SUBMITTED])
            // Tout le dépôt chevauche tout ; sinon le même périmètre exactement.
            ->when($scope !== 'depot', static fn ($query) => $query->where(static fn ($same) => $same->where('scope', 'depot')
                ->orWhere(static fn ($q) => $q->where('scope', $scope)->where('zone_code', $zone)->where('stock_location_id', $locationId))))->exists();
        if ($busy) {
            throw ValidationException::withMessages(['scope' => ['Un inventaire est déjà en cours sur ce périmètre : terminez-le d’abord.']]);
        }

        return DB::transaction(function () use ($id, $depotId, $scope, $zone, $locationId, $locations, $context): PackageInventory {
            $inventory = PackageInventory::create([
                'id' => $id, 'organization_id' => $context->organizationId, 'depot_id' => $depotId, 'reference' => PackageInventory::referenceFor($id), 'scope' => $scope,
                'zone_code' => $zone, 'stock_location_id' => $locationId, 'status' => PackageInventory::OPEN, 'created_by' => $context->user?->id, 'started_at' => now(),
            ]);
            $expected = $this->stock->atDepot($context->organizationId, $depotId)
                ->when($locations !== null, static fn ($query) => $query->whereIn('current_stock_location_id', $locations))->get(['id', 'current_stock_location_id']);
            foreach ($expected->chunk(500) as $chunk) {
                PackageInventoryLine::insert($chunk->map(static fn (Package $package): array => [
                    'id' => (string) Str::ulid(), 'package_inventory_id' => $inventory->id, 'package_id' => $package->id, 'expected_location_id' => $package->current_stock_location_id,
                ])->values()->all());
            }
            $this->audit->execute($context->organizationId, $context->user, 'package_inventory.opened', $inventory, null, ['scope' => $scope, 'zone' => $zone, 'locationId' => $locationId, 'expected' => $expected->count()], null, $context->ipAddress);

            return $inventory;
        });
    }

    /** Un scan, gardé tel quel ; le colis est résolu dans l'organisation (pas seulement au dépôt), pour dire où il devrait être. */
    public function scan(PackageInventory $inventory, string $scanId, string $code, ?string $locationId, ?string $entryMode, CarbonInterface $at, AuditContext $context): PackageInventoryScan
    {
        $existing = PackageInventoryScan::where('package_inventory_id', $inventory->id)->find($scanId);
        if ($existing !== null) {
            return $existing;
        }
        if ($inventory->status !== PackageInventory::OPEN) {
            throw ValidationException::withMessages(['inventoryId' => ['Cet inventaire est soumis : il n’accepte plus de scan.']]);
        }
        if ($locationId !== null && ! StockLocation::where('depot_id', $inventory->depot_id)->whereKey($locationId)->exists()) {
            throw ValidationException::withMessages(['locationId' => ['Emplacement inconnu dans ce dépôt.']]);
        }
        $matches = Package::withCode($code)->whereHas('order', static fn ($order) => $order->where('organization_id', $context->organizationId))->limit(2)->pluck('id');

        // Un code ambigu ou inconnu n'est jamais rattaché d'office à un colis : il reste un scan sans colis, à examiner.
        return PackageInventoryScan::create([
            'id' => $scanId, 'package_inventory_id' => $inventory->id, 'code' => $code, 'package_id' => $matches->count() === 1 ? $matches->first() : null,
            'stock_location_id' => $locationId, 'entry_mode' => $entryMode, 'scanned_by' => $context->user?->id, 'scanned_at' => $at,
        ]);
    }

    public function submit(PackageInventory $inventory, AuditContext $context): PackageInventory
    {
        return $this->move($inventory, PackageInventory::OPEN, PackageInventory::SUBMITTED, ['submitted_by' => $context->user?->id, 'submitted_at' => now()], null, $context);
    }

    public function decide(PackageInventory $inventory, bool $validate, ?string $note, AuditContext $context): PackageInventory
    {
        if (! $validate && trim((string) $note) === '') {
            throw ValidationException::withMessages(['note' => ['Précisez pourquoi les écarts sont rejetés.']]);
        }

        return $this->move($inventory, PackageInventory::SUBMITTED, $validate ? PackageInventory::VALIDATED : PackageInventory::REJECTED,
            ['decided_by' => $context->user?->id, 'decided_at' => now(), 'decision_note' => $note], $note, $context);
    }

    /** @param  array<string, mixed>  $values */
    private function move(PackageInventory $inventory, string $from, string $to, array $values, ?string $note, AuditContext $context): PackageInventory
    {
        return DB::transaction(function () use ($inventory, $from, $to, $values, $note, $context): PackageInventory {
            $locked = PackageInventory::whereKey($inventory->id)->lockForUpdate()->firstOrFail();
            if ($locked->status === $to) {
                return $locked;
            }
            if ($locked->status !== $from) {
                throw ValidationException::withMessages(['status' => ['Cet inventaire n’est pas dans l’état attendu pour ce geste.']]);
            }
            $locked->forceFill([...$values, 'status' => $to, 'version' => $locked->version + 1])->save();
            $this->audit->execute($context->organizationId, $context->user, 'package_inventory.'.$to, $locked, ['status' => $from], ['status' => $to, 'note' => $note], null, $context->ipAddress);

            return $locked;
        });
    }

    /** Les emplacements du périmètre (un emplacement compte ses enfants) ; `null` : tout le dépôt, colis non placés compris. @return list<string>|null */
    private function locations(string $depotId, string $scope, ?string $zone, ?string $locationId): ?array
    {
        if ($scope === 'depot') {
            return null;
        }
        $query = StockLocation::where('depot_id', $depotId);
        $ids = $scope === 'zone'
            ? $query->where('zone_code', (string) $zone)->pluck('id')->all()
            : $query->where(static fn ($q) => $q->whereKey((string) $locationId)->orWhere('parent_location_id', (string) $locationId))->pluck('id')->all();
        if ($ids === []) {
            throw ValidationException::withMessages([$scope === 'zone' ? 'zone' : 'locationId' => ['Périmètre introuvable dans ce dépôt.']]);
        }

        return $ids;
    }
}
