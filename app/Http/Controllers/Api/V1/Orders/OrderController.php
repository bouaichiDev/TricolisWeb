<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Orders;

use App\Http\Controllers\Api\V1\Orders\Concerns\ResolvesOrderScope;
use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Orders\DuplicateOrderRequest;
use App\Http\Requests\Api\V1\Orders\ListOrderRequest;
use App\Http\Requests\Api\V1\Orders\StoreOrderRequest;
use App\Http\Requests\Api\V1\Orders\UpdateOrderRequest;
use App\Http\Requests\Api\V1\Orders\UpdateOrderStatusRequest;
use App\Http\Resources\Api\V1\Orders\OrderDetailResource;
use App\Http\Resources\Api\V1\Orders\OrderListResource;
use App\Modules\Collections\Services\CollectionOrderGuard;
use App\Modules\Mobile\Sync\DeletedPackages;
use App\Modules\Orders\Actions\ChangeOrderStatus;
use App\Modules\Orders\Actions\CreateFullOrder;
use App\Modules\Orders\Actions\DuplicateOrder;
use App\Modules\Orders\DTOs\CreateOrderData;
use App\Modules\Orders\Enums\OrderStatus;
use App\Modules\Orders\Models\Order;
use App\Modules\Orders\Queries\OrderListQuery;
use App\Modules\Orders\Services\OrderScopeGuard;
use App\Modules\Receptions\Services\ReceptionMembership;
use App\Shared\Http\Responses\ApiResponse;
use App\Shared\Support\InputMapper;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Commandes de transport. */
class OrderController extends Controller
{
    use ResolvesOrderScope;

    /** @var array<string, string> */
    private const array MAPPING = [
        'external_reference' => 'externalReference', 'customer_reference' => 'customerReference',
        'order_type' => 'orderType', 'group_code' => 'groupCode', 'order_date' => 'orderDate',
        'currency_code' => 'currencyCode', 'internal_remark' => 'internalRemark', 'worker_remark' => 'workerRemark',
    ];

    /**
     * Lister les commandes de l'organisation active.
     *
     * Permission requise : `orders.view`. Recherche sur le numéro et les
     * références ; filtres `customerId`, `agencyId`, `depotId`, `status`,
     * `source`, `orderType`, `requestedDate`, `city` (ville d'un service),
     * `fromCatalog`, `createdFrom`, `createdTo`.
     */
    public function index(ListOrderRequest $request, OrderListQuery $query): JsonResponse
    {
        $organizationId = $this->requireOrganizationId();
        $this->authorize('viewAny', [Order::class, $organizationId]);

        $paginator = $query->paginate($request, $organizationId);

        return ApiResponse::paginated($paginator->through(fn (Order $order) => new OrderListResource($order)));
    }

    /**
     * Créer une commande complète.
     *
     * Permission requise : `orders.create`. Lignes, colis, affectations
     * colis-lignes, services, contacts et colis servis sont créés dans une seule
     * transaction : si une sous-opération échoue, rien ne subsiste. Les erreurs
     * portent le chemin exact du champ fautif, par exemple
     * `services.0.addressId`. Le numéro est attribué par la séquence.
     */
    public function store(StoreOrderRequest $request, CreateFullOrder $action): JsonResponse
    {
        $organizationId = $this->requireOrganizationId();
        $this->authorize('create', [Order::class, $organizationId]);

        $order = $action->execute(
            CreateOrderData::fromArray($request->validated()),
            $organizationId,
            $request->user(),
            $request,
        );

        return ApiResponse::created(new OrderDetailResource($order->load(['lines', 'packages', 'orderServices'])));
    }

    /**
     * Consulter une commande.
     *
     * Permission requise : `orders.view`. Le détail inclut client, agence,
     * dépôt, lignes, colis et services — chaque service avec son adresse et ses
     * contacts, chaque colis avec son contenu, sans quoi la fiche n'aurait que
     * des identifiants à montrer.
     *
     * Deux relations sont exposées `whenLoaded` et doivent donc être demandées
     * ici, faute de quoi elles disparaissent silencieusement de la réponse :
     * `packages.packageOrderLines` — le contenu d'un colis, sans quoi tout
     * colis paraît vide — et `orderServices.servicePackages` — les colis pris
     * en charge, sans quoi aucun service ne semble en transporter.
     */
    public function show(Request $request, Order $order): JsonResponse
    {
        $this->guardOrder($order);
        $this->authorize('view', $order);

        return ApiResponse::ok(new OrderDetailResource(
            $order->load(['customer', 'agency', 'depot', 'lines', 'packages.packageOrderLines', 'orderServices.service', 'orderServices.address', 'orderServices.contacts', 'orderServices.servicePackages']),
        ));
    }

    /**
     * Modifier l'en-tête d'une commande.
     *
     * Permission requise : `orders.update`. Au-delà du statut `CONFIRMED`, le
     * contenu est figé et la requête est refusée en 409.
     */
    public function update(UpdateOrderRequest $request, Order $order, OrderScopeGuard $guard): JsonResponse
    {
        $organizationId = $this->guardOrder($order);
        $this->authorize('update', $order);
        $this->assertOrderIsEditable($order);

        $data = $request->validated();
        $old = $order->toArray();

        $attributes = InputMapper::map($data, self::MAPPING);

        if (array_key_exists('depotId', $data)) {
            $attributes['depot_id'] = $data['depotId'] === null ? null : $guard->depot($data['depotId'], $organizationId)->id;
        }

        $attributes['updated_by'] = $request->user()->id;
        $order->update($attributes);
        $this->audit($request, $organizationId, 'updated', $order, $old, $order->fresh()->toArray());

        return ApiResponse::ok(new OrderDetailResource($order->fresh()));
    }

    /**
     * Changer le statut d'une commande.
     *
     * Permission requise : `orders.change_status`. La transition doit être
     * autorisée par le workflow ; un motif est obligatoire pour annuler. Les
     * statuts de planification et de facturation ne sont pas assignables ici.
     */
    public function updateStatus(UpdateOrderStatusRequest $request, Order $order, ChangeOrderStatus $action): JsonResponse
    {
        $this->guardOrder($order);
        $this->authorize('changeStatus', $order);

        $data = $request->validated();
        $target = OrderStatus::from($data['status']);

        if ($target === OrderStatus::CANCELLED) {
            $this->authorize('cancel', $order);
        }

        $action->execute($order, $target, $request->user(), $data['reasonCode'] ?? null, $data['reasonText'] ?? null, $request, $request->stockLocations());

        return ApiResponse::ok(new OrderDetailResource($order->fresh()));
    }

    /**
     * Dupliquer une commande.
     *
     * Permission requise : `orders.duplicate`. La copie repart en brouillon avec
     * un nouveau numéro. Numéro d'origine, historique, audit, planification,
     * facturation et données d'exécution ne sont jamais copiés ; les documents
     * ne le sont que sur demande explicite.
     */
    public function duplicate(DuplicateOrderRequest $request, Order $order, DuplicateOrder $action): JsonResponse
    {
        $this->guardOrder($order);
        $this->authorize('duplicate', $order);

        $copy = $action->execute($order, $request->options(), $request->user(), $request);

        return ApiResponse::created(new OrderDetailResource($copy->load(['lines', 'packages', 'orderServices'])));
    }

    /**
     * Supprimer une commande. Permission requise : `orders.delete`. Seule une commande encore modifiable, sans encaissement
     * engagé, peut être supprimée ; au-delà, l'annulation.
     *
     * @response 204
     */
    public function destroy(Request $request, Order $order): JsonResponse
    {
        $organizationId = $this->guardOrder($order);
        $this->authorize('delete', $order);

        if (! $order->allowsContentChanges() || app(ReceptionMembership::class)->blocksDeletion($order) || $order->packages()->whereHas('anomalies')->exists()) {
            return ApiResponse::error('Une commande engagée ne se supprime pas : annulez-la.', 409);
        }
        CollectionOrderGuard::assertFree($order->orderServices()->pluck('id')->all(), 'suppression de la commande');
        $this->audit($request, $organizationId, 'deleted', $order, [...$order->toArray(), DeletedPackages::PACKAGE_IDS => $order->packages()->pluck('id')->all()], null);
        $order->delete();

        return ApiResponse::noContent();
    }
}
