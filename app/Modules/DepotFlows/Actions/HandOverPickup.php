<?php

declare(strict_types=1);

namespace App\Modules\DepotFlows\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\DepotFlows\Models\DepotPickup;
use App\Modules\DepotFlows\Models\DepotPickupPackage;
use App\Modules\Mobile\Actions\LinkMobileMedia;
use App\Modules\Mobile\Sync\DepotStock;
use App\Modules\Orders\Models\OrderService;
use App\Modules\Orders\Models\OrderServicePackage;
use App\Modules\Pallets\Actions\PalletContent;
use App\Modules\Pallets\Models\DepotMovement;
use App\Modules\Pallets\Models\Pallet;
use App\Modules\Pallets\Services\DepotMovements;
use App\Modules\ProofOfDelivery\Actions\CreateProofOfDeliveryAction;
use App\Modules\ProofOfDelivery\DTOs\CreateProofOfDeliveryData;
use App\Modules\Tours\Actions\CloseOrderService;
use App\Shared\Support\AuditContext;
use Carbon\CarbonInterface;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Remettre au bénéficiaire, au dépôt, les colis d'un service « retrait » (objectif 4). Sans tournée : la preuve de
 * livraison n'a pas d'arrêt. Seuls des colis de ce service, au stock du dépôt, pas encore remis, se remettent ; les
 * autres restent manquants, avec un motif (remise partielle). Chaque colis remis quitte sa palette, passe « livré »
 * (il sort du stock), laisse un mouvement et un audit. Tous remis : le service reçoit son issue si le référentiel
 * déclare la transition (jamais forcée). Rejouée avec le même identifiant : rien n'est refait.
 */
final readonly class HandOverPickup
{
    public function __construct(
        private DepotStock $stock, private LinkMobileMedia $media, private CreateProofOfDeliveryAction $proofs, private PalletContent $pallets,
        private DepotMovements $movements, private CloseOrderService $close, private WriteAuditLog $audit,
    ) {}

    /**
     * @param  array{recipientName: string, recipientRole: string, identityType?: string|null, identityLast4?: string|null, handed: list<string>, missingReason?: string|null, signatureSha256: string, photoSha256s?: list<string>, remark?: string|null}  $data
     * @return array{pickup: DepotPickup, serviceClosed: bool}
     */
    public function execute(string $id, string $depotId, OrderService $service, array $data, CarbonInterface $at, AuditContext $context): array
    {
        $existing = DepotPickup::find($id);
        if ($existing !== null) {
            return ['pickup' => $existing, 'serviceClosed' => $existing->missing_count === 0];
        }
        $gone = array_values((array) config('mobile.depot.gone_statuses'));

        return DB::transaction(function () use ($id, $depotId, $service, $data, $at, $context, $gone): array {
            $lines = OrderServicePackage::with('package')->where('order_service_id', $service->id)->lockForUpdate()->get()->keyBy('id');
            $open = $lines->reject(static fn (OrderServicePackage $line): bool => in_array($line->status, $gone, true));
            $wanted = array_values(array_unique(array_map(mb_strtoupper(...), $data['handed'])));
            // Filtrer par clé : `only()` d'une collection Eloquent réindexe, et les manquants se calculent par clé.
            $handed = $open->filter(static fn (OrderServicePackage $line, string $key): bool => in_array($key, $wanted, true));
            if (count($wanted) !== $handed->count()) {
                throw ValidationException::withMessages(['handed' => ['Un colis scanné n’appartient pas à ce retrait, ou a déjà été remis.']]);
            }
            $here = $this->stock->atDepot($context->organizationId, $depotId)->whereIn('id', $handed->pluck('package_id'))->pluck('id')->flip();
            $absent = $handed->reject(static fn (OrderServicePackage $line): bool => $here->has($line->package_id));
            if ($absent->isNotEmpty()) {
                throw ValidationException::withMessages(['handed' => ['Colis absent du stock du dépôt : '.$absent->map(static fn ($line) => $line->package?->barcode)->implode(', ').'.']]);
            }
            $missing = $open->diffKeys($handed);
            if ($missing->isNotEmpty() && trim((string) ($data['missingReason'] ?? '')) === '') {
                throw ValidationException::withMessages(['missingReason' => ['Des colis manquent : précisez le motif de la remise partielle.']]);
            }

            $pickup = DepotPickup::create([
                'id' => $id, 'organization_id' => $context->organizationId, 'depot_id' => $depotId, 'order_id' => $service->order_id, 'order_service_id' => $service->id,
                'recipient_name' => $data['recipientName'], 'recipient_role' => $data['recipientRole'], 'identity_type' => $data['identityType'] ?? null,
                'identity_last4' => $data['identityLast4'] ?? null, 'status' => $missing->isEmpty() ? DepotPickup::COMPLETE : DepotPickup::PARTIAL,
                'handed_count' => $handed->count(), 'missing_count' => $missing->count(), 'missing_reason' => $missing->isEmpty() ? null : $data['missingReason'],
                'created_by' => $context->user?->id, 'picked_up_at' => $at,
            ]);
            $signature = $this->media->execute($pickup, $data['signatureSha256'], 'proof_signature', 'depot_pickup.proof_media_linked', $context);
            $photos = collect($data['photoSha256s'] ?? [])->map(fn (string $sha) => $this->media->execute($pickup, $sha, 'proof_photo', 'depot_pickup.proof_media_linked', $context));
            $proof = $this->proofs->execute(new CreateProofOfDeliveryData(
                orderId: $service->order_id, recipientName: $data['recipientName'], deliveredAt: $at->utc()->toDateTimeString(), orderServiceId: $service->id,
                signatureDocumentId: $signature->id, photoDocumentId: $photos->first()?->id, remark: $data['remark'] ?? null,
            ), $context);
            $pickup->forceFill(['proof_of_delivery_id' => $proof->id])->save();

            $delivered = (string) config('mobile.driver.delivery.delivered');
            foreach ($handed as $line) {
                $this->handOne($pickup, $line, $depotId, $delivered, $context);
            }
            foreach ($missing as $line) {
                DepotPickupPackage::create(['depot_pickup_id' => $pickup->id, 'order_service_package_id' => $line->id, 'package_id' => $line->package_id, 'outcome' => DepotPickupPackage::MISSING]);
            }
            $closed = $missing->isEmpty() && $this->closeService($service, $context);
            $this->audit->execute($context->organizationId, $context->user, 'depot_pickup.recorded', $pickup, null, [
                'status' => $pickup->status, 'recipientRole' => $pickup->recipient_role, 'identityType' => $pickup->identity_type,
                'handed' => $handed->count(), 'missing' => $missing->count(), 'proofId' => $proof->id, 'photos' => $photos->count(), 'serviceClosed' => $closed,
            ], null, $context->ipAddress);

            return ['pickup' => $pickup, 'serviceClosed' => $closed];
        });
    }

    private function handOne(DepotPickup $pickup, OrderServicePackage $line, string $depotId, string $delivered, AuditContext $context): void
    {
        $package = $line->package;
        $pallet = Pallet::whereIn('id', DB::table('pallet_packages')->where('package_id', $line->package_id)->select('pallet_id'))->where('status', Pallet::ACTIVE)->first();
        if ($pallet !== null && $package !== null) {
            $this->pallets->remove($pallet, $package, $context);
        }
        $from = $line->status;
        $line->forceFill(['status' => $delivered])->save();
        DepotPickupPackage::create(['depot_pickup_id' => $pickup->id, 'order_service_package_id' => $line->id, 'package_id' => $line->package_id, 'outcome' => DepotPickupPackage::HANDED, 'from_location_id' => $package?->current_stock_location_id]);
        $this->movements->record($depotId, DepotMovement::PACKAGE_PICKED_UP, ['package_id' => $line->package_id, 'from_location_id' => $package?->current_stock_location_id], $context);
        $this->audit->execute($context->organizationId, $context->user, 'order_service_package.picked_up', $line, ['status' => $from], ['status' => $delivered, 'pickupId' => $pickup->id], null, $context->ipAddress);
    }

    /** L'issue « effectué » si le référentiel déclare la transition ; sinon le service garde son statut (dit dans l'audit). */
    private function closeService(OrderService $service, AuditContext $context): bool
    {
        $completed = (string) config('depot.pickup.completed_status');
        try {
            $this->close->execute($service, $completed, null, [$completed], $context);

            return true;
        } catch (ValidationException) {
            return false;
        }
    }
}
