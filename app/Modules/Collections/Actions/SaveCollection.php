<?php

declare(strict_types=1);

namespace App\Modules\Collections\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Collections\Exceptions\CollectionConflict;
use App\Modules\Collections\Models\OrderServiceCollection;
use App\Modules\Collections\Services\CollectionStatus;
use App\Modules\Collections\Services\CollectionTotals;
use App\Modules\Orders\Models\OrderService;
use App\Shared\Support\AuditContext;
use App\Shared\Support\Money;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Pose ou corrige ce qu'il faut encaisser sur un service. Le service est relu sous verrou : deux écritures concurrentes ne
 * font qu'un attendu. Une fois des montants déclarés ou validés, l'attendu ne passe pas dessous et la devise ne change plus.
 * Devise : celle de la commande, à défaut d'en recevoir une ; une autre est refusée.
 */
final readonly class SaveCollection
{
    public function __construct(private CollectionStatus $status, private WriteAuditLog $audit) {}

    /**
     * @param  array{expectedAmount: mixed, currencyCode?: string|null, beneficiary?: string|null, reference?: string|null}  $data
     */
    public function execute(OrderService $service, array $data, AuditContext $context): OrderServiceCollection
    {
        return DB::transaction(function () use ($service, $data, $context): OrderServiceCollection {
            $locked = OrderService::with('order:id,currency_code')->whereKey($service->id)->lockForUpdate()->firstOrFail();
            $collection = OrderServiceCollection::where('order_service_id', $locked->id)->lockForUpdate()->first();
            $currency = $this->currency($locked, $data['currencyCode'] ?? null, $collection);
            $expected = Money::round((string) $data['expectedAmount']);
            $values = ['expected_amount' => $expected, 'currency_code' => $currency, ...array_intersect_key($data, array_flip(['beneficiary', 'reference']))];

            if ($collection === null) {
                $collection = OrderServiceCollection::create([
                    ...$values, 'organization_id' => $context->organizationId, 'order_service_id' => $locked->id,
                    'status' => (string) config('collections.statuses.pending'), 'created_by' => $context->user?->id,
                ]);
                $this->audit->execute($context->organizationId, $context->user, 'collection.created', $collection, null,
                    $collection->only(['order_service_id', 'expected_amount', 'currency_code', 'beneficiary', 'reference', 'status']), null, $context->ipAddress);

                return $collection;
            }

            $totals = CollectionTotals::of($collection);
            if (bccomp($expected, $totals->committed(), 2) < 0) {
                throw CollectionConflict::belowDeclared($totals->committed(), $collection->currency_code);
            }
            if ($currency !== $collection->currency_code && bccomp($totals->committed(), '0', 2) > 0) {
                throw CollectionConflict::currencyLocked();
            }

            $before = $collection->only(['expected_amount', 'currency_code', 'beneficiary', 'reference', 'status']);
            $collection->update($values);
            $this->status->sync($collection);
            $this->audit->execute($context->organizationId, $context->user, 'collection.updated', $collection, $before, $collection->only(array_keys($before)), null, $context->ipAddress);

            return $collection;
        });
    }

    private function currency(OrderService $service, ?string $sent, ?OrderServiceCollection $collection): string
    {
        $order = $service->order?->currency_code;
        $currency = $sent === null ? ($collection->currency_code ?? $order) : strtoupper($sent);

        if ($currency === null) {
            throw ValidationException::withMessages(['currencyCode' => ['Cette commande n’a pas de devise : précisez-la.']]);
        }
        if ($order !== null && $currency !== $order) {
            throw ValidationException::withMessages(['currencyCode' => ["Un encaissement se fait dans la devise de la commande ({$order})."]]);
        }

        return $currency;
    }
}
