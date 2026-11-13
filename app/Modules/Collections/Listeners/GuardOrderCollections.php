<?php

declare(strict_types=1);

namespace App\Modules\Collections\Listeners;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Collections\Models\OrderServiceCollection;
use App\Modules\Collections\Services\CollectionOrderGuard;
use App\Modules\Identity\Models\User;
use App\Modules\Orders\Enums\OrderServiceStatus;
use App\Modules\Orders\Enums\OrderStatus;
use App\Modules\Orders\Models\Order;
use App\Modules\Orders\Models\OrderService;
use App\Shared\Support\AuditContext;

/**
 * Les gestes d'une commande qui touchent l'argent d'un encaissement, gardés au niveau du modèle : quel que soit le chemin
 * (back-office, portail, import), une annulation, une suppression, un changement de devise ou de client passe ici.
 * `CollectionOrderGuard` dit ce qui est refusé. Sans montant engagé, la devise de l'encaissement suit celle de la commande.
 */
final readonly class GuardOrderCollections
{
    public function __construct(private CollectionOrderGuard $guard, private WriteAuditLog $audit) {}

    public function orderUpdating(Order $order): void
    {
        $services = static fn (): array => $order->orderServices()->pluck('id')->map(static fn ($id): string => (string) $id)->all();

        if ($order->isDirty('customer_id')) {
            CollectionOrderGuard::assertFree($services(), 'changement de client');
        }
        if ($order->isDirty('currency_code')) {
            CollectionOrderGuard::assertFree($services(), 'changement de devise');
        }
        if ($order->isDirty('status') && $order->status === OrderStatus::CANCELLED) {
            CollectionOrderGuard::assertFree($services(), 'annulation de la commande');
        }
    }

    /** Rien d'engagé (sinon `orderUpdating` aurait refusé) : l'attendu passe dans la nouvelle devise, audité. */
    public function orderUpdated(Order $order): void
    {
        if (! $order->wasChanged('currency_code') || $order->currency_code === null) {
            return;
        }
        $collections = OrderServiceCollection::whereIn('order_service_id', $order->orderServices()->select('id'))->where('currency_code', '!=', $order->currency_code)->get();

        foreach ($collections as $collection) {
            $before = $collection->only(['currency_code']);
            $collection->update(['currency_code' => $order->currency_code]);
            $this->audit->execute($collection->organization_id, $this->user(), 'collection.updated', $collection, $before, $collection->only(['currency_code']), null, request()?->ip());
        }
    }

    public function orderDeleting(Order $order): void
    {
        $ids = $order->orderServices()->pluck('id')->map(static fn ($id): string => (string) $id)->all();
        $this->guard->release($ids, 'suppression de la commande', $this->context($order->organization_id));
    }

    public function serviceUpdating(OrderService $service): void
    {
        if ($service->isDirty('status') && $service->status === OrderServiceStatus::CANCELLED) {
            CollectionOrderGuard::assertFree([(string) $service->id], 'annulation du service');
        }
    }

    public function serviceDeleting(OrderService $service): void
    {
        $organizationId = OrderServiceCollection::where('order_service_id', $service->id)->value('organization_id');
        if ($organizationId !== null) {
            $this->guard->release([(string) $service->id], 'retrait du service', $this->context((string) $organizationId));
        }
    }

    private function context(string $organizationId): AuditContext
    {
        return new AuditContext($organizationId, $this->user(), request()?->ip());
    }

    private function user(): ?User
    {
        $user = auth()->user();

        return $user instanceof User ? $user : null;
    }
}
