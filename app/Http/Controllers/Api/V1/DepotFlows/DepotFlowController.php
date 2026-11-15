<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\DepotFlows;

use App\Http\Controllers\Api\V1\Concerns\BuildsAuditContext;
use App\Http\Controllers\Controller;
use App\Modules\DepotFlows\Actions\PackageInventories;
use App\Modules\DepotFlows\Models\DepotPickup;
use App\Modules\DepotFlows\Models\DepotTransfer;
use App\Modules\DepotFlows\Models\PackageInventory;
use App\Modules\DepotFlows\Queries\DepotPickupsDue;
use App\Modules\DepotFlows\Queries\DepotTransferRows;
use App\Modules\DepotFlows\Queries\InventoryReport;
use App\Modules\DepotFlows\Queries\InventoryRows;
use App\Modules\Receptions\Services\DepotAccess;
use App\Shared\Http\Responses\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Les flux du dépôt au back-office (objectif 10) : retraits (attendus et remis), transferts, inventaires et leur
 * décision. Lecture limitée aux dépôts servis par l'utilisateur (`DepotAccess`) ; aucune écriture de stock ici.
 */
class DepotFlowController extends Controller
{
    use BuildsAuditContext;

    public function __construct(private readonly DepotAccess $depots) {}

    public function pickups(Request $request, DepotPickupsDue $due): JsonResponse
    {
        [$organizationId, $depotIds] = $this->scope($request, 'viewAny', DepotPickup::class);
        $done = DepotPickup::with(['depot:id,name', 'order:id,order_number'])->where('organization_id', $organizationId)->whereIn('depot_id', $depotIds)
            ->latest('picked_up_at')->limit(200)->get()->map(static fn (DepotPickup $pickup): array => [
                'id' => $pickup->id, 'depot' => $pickup->depot?->name, 'orderNumber' => $pickup->order?->order_number, 'recipientName' => $pickup->recipient_name,
                'recipientRole' => $pickup->recipient_role, 'identityType' => $pickup->identity_type, 'status' => $pickup->status,
                'handed' => $pickup->handed_count, 'missing' => $pickup->missing_count, 'missingReason' => $pickup->missing_reason,
                'proofId' => $pickup->proof_of_delivery_id, 'pickedUpAt' => $pickup->picked_up_at?->toIso8601String(),
            ]);

        return ApiResponse::ok(['due' => collect($depotIds)->flatMap(static fn (string $depotId): array => $due->rows($organizationId, $depotId))->values(), 'done' => $done->values()]);
    }

    public function transfers(Request $request): JsonResponse
    {
        [$organizationId, $depotIds] = $this->scope($request, 'viewAny', DepotTransfer::class);
        $transfers = DepotTransfer::with(['fromDepot:id,name', 'toDepot:id,name', 'receptions:id,status'])->where('organization_id', $organizationId)
            ->where(static fn ($mine) => $mine->whereIn('from_depot_id', $depotIds)->orWhereIn('to_depot_id', $depotIds))
            ->when($request->query('status'), static fn ($query, $status) => $query->where('status', $status))->latest()->limit(200)->get();

        return ApiResponse::ok(DepotTransferRows::rows($transfers->all()));
    }

    public function inventories(Request $request): JsonResponse
    {
        [$organizationId, $depotIds] = $this->scope($request, 'viewAny', PackageInventory::class);
        $sessions = PackageInventory::with(['location:id,location_code', 'depot:id,name'])->where('organization_id', $organizationId)->whereIn('depot_id', $depotIds)
            ->when($request->query('status'), static fn ($query, $status) => $query->where('status', $status))->latest('started_at')->limit(200)->get();

        return ApiResponse::ok($sessions->map(static fn (PackageInventory $session): array => [...InventoryRows::row($session, false), 'depot' => $session->depot?->name])->values());
    }

    public function inventory(Request $request, string $inventory, InventoryReport $report): JsonResponse
    {
        $session = $this->session($request, $inventory, 'viewAny');

        return ApiResponse::ok([...InventoryRows::row($session, false), 'report' => $report->for($session)]);
    }

    public function decide(Request $request, string $inventory, PackageInventories $inventories, InventoryReport $report): JsonResponse
    {
        $session = $this->session($request, $inventory, 'decide');
        $data = $request->validate(['decision' => ['required', 'string', 'in:validate,reject'], 'note' => ['nullable', 'string', 'max:1000']]);
        $session = $inventories->decide($session, $data['decision'] === 'validate', $data['note'] ?? null, $this->auditContext($request, $session->organization_id));

        return ApiResponse::ok([...InventoryRows::row($session, false), 'report' => $report->for($session)]);
    }

    private function session(Request $request, string $id, string $ability): PackageInventory
    {
        [$organizationId, $depotIds] = $this->scope($request, $ability, PackageInventory::class);

        return PackageInventory::with('location:id,location_code')->where('organization_id', $organizationId)->whereIn('depot_id', $depotIds)->whereKey($id)
            ->firstOr(static fn () => abort(404, 'Inventaire introuvable.'));
    }

    /** @return array{0: string, 1: list<string>} */
    private function scope(Request $request, string $ability, string $model): array
    {
        $organizationId = $this->requireOrganizationId();
        $this->authorize($ability, [$model, $organizationId]);

        return [$organizationId, $this->depots->depotIdsFor($request->user(), $organizationId)];
    }
}
