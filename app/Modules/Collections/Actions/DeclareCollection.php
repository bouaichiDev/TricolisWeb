<?php

declare(strict_types=1);

namespace App\Modules\Collections\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Collections\DTOs\DeclareCollectionData;
use App\Modules\Collections\Exceptions\CollectionConflict;
use App\Modules\Collections\Models\CollectionDeclaration;
use App\Modules\Collections\Models\OrderServiceCollection;
use App\Modules\Collections\Services\CollectionTotals;
use App\Shared\Support\AuditContext;
use App\Shared\Support\Money;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

/**
 * Le chauffeur déclare un montant sur un encaissement attendu. L'encaissement est relu sous verrou : deux appareils ne
 * dépassent pas le reste à eux deux. Au-delà du reste : conflit, jamais de plafond. Rien n'est validé ici, aucun paiement
 * n'est créé, ni facture ni règlement touchés. L'appelant vérifie le chauffeur, la tournée et l'arrêt.
 */
final readonly class DeclareCollection
{
    public function __construct(private WriteAuditLog $audit) {}

    public function execute(DeclareCollectionData $data, AuditContext $context): CollectionDeclaration
    {
        return DB::transaction(function () use ($data, $context): CollectionDeclaration {
            $collection = OrderServiceCollection::inOrganization($context->organizationId)->where('order_service_id', $data->orderServiceId)
                ->with('orderService.order:id,currency_code')->lockForUpdate()->first()
                ?? throw new NotFoundHttpException('Aucun encaissement n’est prévu sur ce service.');
            $this->assertCurrency($collection, $data->currency);

            $amount = Money::round($data->amount);
            $totals = CollectionTotals::of($collection);
            if (bccomp($amount, $totals->remaining, 2) > 0) {
                throw CollectionConflict::exceedsRemaining($amount, $totals->remaining, $collection->currency_code);
            }

            $declaration = CollectionDeclaration::create([
                'organization_id' => $collection->organization_id, 'order_service_collection_id' => $collection->id, 'amount' => $amount,
                'currency_code' => $collection->currency_code, 'method' => $data->method, 'reference' => $data->reference, 'declared_by' => $context->user?->id,
                'driver_id' => $data->driverId, 'declared_at_device' => $data->declaredAtDevice, 'declared_at' => now(), 'operation_id' => $data->operationId,
                'status' => (string) config('collections.declaration_statuses.declared'),
            ]);
            $this->audit->execute($context->organizationId, $context->user, 'collection_declaration.declared', $declaration, null,
                $declaration->only(['order_service_collection_id', 'amount', 'currency_code', 'method', 'reference', 'driver_id', 'status', 'operation_id']), null, $context->ipAddress);

            return $declaration;
        });
    }

    /** La devise de l'encaissement fait foi : ni l'appareil ni la commande ne la contredisent. */
    private function assertCurrency(OrderServiceCollection $collection, ?string $sent): void
    {
        $order = $collection->orderService?->order?->currency_code;

        if (($sent !== null && strtoupper($sent) !== $collection->currency_code) || ($order !== null && $order !== $collection->currency_code)) {
            throw ValidationException::withMessages(['currency' => ["La devise ne correspond pas à l’encaissement attendu ({$collection->currency_code})."]]);
        }
    }
}
