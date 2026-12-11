<?php

use App\Modules\Addresses\Models\Address;
use App\Modules\Addresses\Models\EntityAddress;
use App\Modules\Audit\Models\AuditLog;
use App\Modules\Collections\Actions\SaveCollection;
use App\Modules\Collections\Models\CollectionDeclaration;
use App\Modules\Collections\Models\OrderServiceCollection;
use App\Modules\Customers\Models\Customer;
use App\Modules\Orders\Actions\ReplaceOrderContent;
use App\Modules\Orders\Models\Order;
use App\Modules\Orders\Models\OrderService;
use App\Modules\Orders\Models\Service;
use App\Shared\Support\AuditContext;
use Symfony\Component\HttpKernel\Exception\ConflictHttpException;
use Tests\Support\Collections;

/**
 * Ce qu'une commande ne peut plus subir quand un encaissement de ses services est engagé (déclaré ou validé) : retrait ou
 * annulation du service, suppression ou annulation de la commande, changement de devise ou de client. Le reste du contenu
 * reste libre ; sans montant engagé, l'encaissement suit (devise) ou part avec son service, audité.
 */
beforeEach(function (): void {
    $this->seed();
    $this->s = Collections::scenario();
    $this->order = Order::factory()->forOrganization($this->s->org)->create(['currency_code' => 'CHF']);
    // Prestation et adresse de l'organisation : une réécriture les revérifie.
    $catalogue = Service::factory()->create(['organization_id' => $this->s->org->id]);
    $address = Address::factory()->create();
    EntityAddress::create(['organization_id' => $this->s->org->id, 'address_id' => $address->id, 'entity_type' => 'organization', 'entity_id' => $this->s->org->id]);
    $this->service = OrderService::factory()->forOrder($this->order)->create(['service_id' => $catalogue->id, 'address_id' => $address->id, 'sequence' => 1]);
    $this->collection = app(SaveCollection::class)->execute($this->service, ['expectedAmount' => '80.00'], new AuditContext($this->s->org->id, authUser()));
    $this->api = fn () => $this->actingAs(authUser(), 'sanctum')->withHeaders(['X-Organization-Id' => $this->s->org->id]);
    $this->url = "/api/v1/orders/{$this->order->id}";
});

it('refuse en 409 chaque geste qui touche l’argent une fois un montant déclaré', function (): void {
    Collections::declared($this->s, '30.00', serviceId: $this->service->id);
    $services = AuditLog::where('action', 'deleted')->count();

    ($this->api)()->deleteJson("{$this->url}/services/{$this->service->id}")->assertStatus(409)
        ->assertJsonPath('message', 'Retrait du service impossible : un encaissement déjà déclaré ou validé porte sur un service de cette commande. Faites d’abord refuser ses déclarations dans les encaissements.');
    ($this->api)()->patchJson("{$this->url}/services/{$this->service->id}/status", ['status' => 'cancelled'])->assertStatus(409);
    ($this->api)()->patchJson($this->url, ['currencyCode' => 'EUR'])->assertStatus(409)->assertJsonPath('message', fn (string $m): bool => str_starts_with($m, 'Changement de devise impossible'));
    ($this->api)()->patchJson("{$this->url}/status", ['status' => 'cancelled', 'reasonText' => 'Client absent'])->assertStatus(409);
    ($this->api)()->deleteJson($this->url)->assertStatus(409);
    expect(fn () => $this->order->fresh()->update(['customer_id' => Customer::factory()->create(['organization_id' => $this->s->org->id])->id]))
        ->toThrow(ConflictHttpException::class, 'Changement de client impossible');

    expect($this->order->fresh()->only(['currency_code', 'status']))->toMatchArray(['currency_code' => 'CHF'])
        ->and($this->service->fresh()->status->value)->not->toBe('cancelled')
        ->and(AuditLog::where('action', 'deleted')->count())->toBe($services)
        ->and($this->collection->fresh())->not->toBeNull();
});

it('laisse libre le reste du contenu : instructions, créneau, en-tête', function (): void {
    Collections::declared($this->s, '30.00', serviceId: $this->service->id);

    ($this->api)()->patchJson("{$this->url}/services/{$this->service->id}", ['instructions' => 'Sonner deux fois', 'requestedDate' => now()->addDay()->toDateString()])->assertOk();
    ($this->api)()->patchJson($this->url, ['customerReference' => 'REF-42', 'workerRemark' => 'Fragile'])->assertOk();
    ($this->api)()->postJson("/api/v1/order-services/{$this->service->id}/collection", ['expectedAmount' => '29.99'])->assertStatus(409);

    expect($this->collection->fresh()->expected_amount)->toBe('80.00')->and($this->order->fresh()->customer_reference)->toBe('REF-42');
});

it('retire l’encaissement avec son service quand rien n’est engagé, déclarations refusées comprises, et l’audite', function (): void {
    $refused = Collections::declared($this->s, '30.00', serviceId: $this->service->id);
    ($this->api)()->postJson("/api/v1/collection-declarations/{$refused->id}/reject", ['reason' => 'Erreur de service'])->assertOk();

    ($this->api)()->deleteJson("{$this->url}/services/{$this->service->id}")->assertNoContent();

    $audit = AuditLog::where('action', 'collection.deleted')->where('entity_id', $this->collection->id)->sole();
    expect(OrderServiceCollection::find($this->collection->id))->toBeNull()->and(CollectionDeclaration::find($refused->id))->toBeNull()
        ->and($audit->old_values)->toMatchArray(['expected_amount' => '80.00', 'currency_code' => 'CHF'])
        ->and($audit->old_values['declarations'][0])->toMatchArray(['id' => $refused->id, 'status' => 'rejected', 'rejection_reason' => 'Erreur de service']);
});

it('fait suivre à l’attendu la devise de la commande tant que rien n’est engagé', function (): void {
    ($this->api)()->patchJson($this->url, ['currencyCode' => 'EUR'])->assertOk();

    expect($this->collection->fresh()->currency_code)->toBe('EUR')
        ->and(AuditLog::where('action', 'collection.updated')->where('entity_id', $this->collection->id)->latest('id')->first()->new_values)->toBe(['currency_code' => 'EUR']);
});

it('réécrit le contenu en reposant l’attendu sur le service de même séquence, et refuse une fois un montant déclaré', function (): void {
    $services = [['serviceId' => $this->service->service_id, 'addressId' => $this->service->address_id, 'sequence' => 1, 'serviceNumber' => 'S-1', 'requestedDate' => now()->toDateString(), 'quantity' => 1, 'unit' => 'delivery',
        'requiredTimeMinutes' => 30, 'remainingTimeMinutes' => 30, 'weight' => 0, 'volume' => 0, 'packageCount' => 0,
        'customerUnitPrice' => 0, 'customerTotalPrice' => 0, 'providerUnitCost' => 0, 'providerTotalCost' => 0]];

    app(ReplaceOrderContent::class)->execute($this->order, [], [], [], $services, authUser());

    $carried = OrderServiceCollection::whereIn('order_service_id', $this->order->orderServices()->select('id'))->sole();
    expect($carried->only(['expected_amount', 'currency_code', 'status']))->toBe(['expected_amount' => '80.00', 'currency_code' => 'CHF', 'status' => 'pending'])
        ->and(AuditLog::where('action', 'collection.carried_over')->where('entity_id', $carried->id)->exists())->toBeTrue();

    Collections::declared($this->s, '10.00', serviceId: $carried->order_service_id);
    expect(fn () => app(ReplaceOrderContent::class)->execute($this->order->fresh(), [], [], [], $services, authUser()))
        ->toThrow(ConflictHttpException::class, 'Réécriture de la commande impossible');
    expect($carried->fresh())->not->toBeNull();
});
