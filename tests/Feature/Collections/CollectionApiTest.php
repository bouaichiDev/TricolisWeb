<?php

use App\Modules\Audit\Models\AuditLog;
use App\Modules\Collections\Actions\DeclareCollection;
use App\Modules\Collections\Actions\SaveCollection;
use App\Modules\Collections\DTOs\DeclareCollectionData;
use App\Modules\Collections\Models\OrderServiceCollection;
use App\Modules\Identity\Models\User;
use App\Modules\Orders\Models\Order;
use App\Modules\Orders\Models\OrderService;
use App\Modules\Orders\Services\OrderContentEngagement;
use App\Modules\Organizations\Models\OrganizationUser;
use App\Shared\Enums\UserStatus;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Str;
use Tests\Support\Collections;

/**
 * L'attendu d'un service, au back-office : créé puis corrigé, jamais sous ce qui est déjà déclaré, dans la devise de la
 * commande ; une autre organisation n'existe pas (404), une permission manquante répond 403.
 */
beforeEach(function (): void {
    $this->seed();
    $this->s = Collections::scenario();
    $this->api = fn () => $this->actingAs(authUser(), 'sanctum')->withHeaders(['X-Organization-Id' => $this->s->org->id]);
    $this->declare = fn (string $amount) => app(DeclareCollection::class)->execute(new DeclareCollectionData(
        $this->s->service->id, $amount, 'cash', null, null, (string) Str::uuid(), $this->s->driver->id, null,
    ), new AuditContext($this->s->org->id));
});

it('crée l’attendu d’un service dans la devise de la commande, puis le corrige', function (): void {
    $other = OrderService::factory()->create(['order_id' => $this->s->service->order_id]);

    ($this->api)()->postJson("/api/v1/order-services/{$other->id}/collection", ['expectedAmount' => '80.50', 'beneficiary' => 'IKEA'])
        ->assertCreated()->assertJsonPath('data.currencyCode', 'CHF')->assertJsonPath('data.totals.remaining', '80.50')->assertJsonPath('data.status', 'pending');
    ($this->api)()->postJson("/api/v1/order-services/{$other->id}/collection", ['expectedAmount' => 90, 'reference' => 'R-2'])
        ->assertOk()->assertJsonPath('data.expectedAmount', '90.00')->assertJsonPath('data.beneficiary', 'IKEA')->assertJsonPath('data.reference', 'R-2');
    $id = OrderServiceCollection::where('order_service_id', $other->id)->sole()->id;

    expect(AuditLog::whereIn('action', ['collection.created', 'collection.updated'])->where('entity_id', $id)->pluck('action')->sort()->values()->all())
        ->toBe(['collection.created', 'collection.updated']);
});

it('refuse un attendu sous ce qui est déjà déclaré, une autre devise, ou un montant mal formé', function (): void {
    ($this->declare)('70.00');
    $url = "/api/v1/order-services/{$this->s->service->id}/collection";

    ($this->api)()->postJson($url, ['expectedAmount' => '69.99'])
        ->assertStatus(409)->assertJsonPath('message', 'Le montant attendu ne peut pas passer sous ce qui est déjà déclaré ou validé (70.00 CHF).');
    ($this->api)()->postJson($url, ['expectedAmount' => '70', 'currencyCode' => 'EUR'])->assertUnprocessable()->assertJsonValidationErrors('currencyCode');
    ($this->api)()->postJson($url, ['expectedAmount' => '70.123'])->assertUnprocessable()->assertJsonValidationErrors('expectedAmount');
    ($this->api)()->postJson($url, ['expectedAmount' => '70'])->assertOk();

    expect($this->s->collection->fresh()->expected_amount)->toBe('70.00');
});

it('ne laisse rien voir ni écrire d’une autre organisation, quoi qu’envoie le client', function (): void {
    $foreign = OrderService::factory()->create();
    $foreignCollection = OrderServiceCollection::create(['organization_id' => $foreign->order->organization_id, 'order_service_id' => $foreign->id,
        'expected_amount' => '10.00', 'currency_code' => 'MAD', 'status' => 'pending']);

    ($this->api)()->postJson("/api/v1/order-services/{$foreign->id}/collection", ['expectedAmount' => '5'])->assertNotFound();
    ($this->api)()->getJson("/api/v1/collections/{$foreignCollection->id}")->assertNotFound();
    $listed = ($this->api)()->getJson('/api/v1/collections')->assertOk()->json('data');

    expect(collect($listed)->pluck('id')->all())->toBe([$this->s->collection->id])->and($foreignCollection->fresh()->expected_amount)->toBe('10.00');
});

it('exige la permission, l’organisation ne suffisant pas', function (): void {
    $user = User::factory()->create(['status' => UserStatus::ACTIVE]);
    OrganizationUser::create(['organization_id' => $this->s->org->id, 'user_id' => $user->id, 'is_owner' => false, 'is_primary' => true, 'status' => UserStatus::ACTIVE, 'joined_at' => now()]);
    $as = fn () => $this->actingAs($user, 'sanctum')->withHeaders(['X-Organization-Id' => $this->s->org->id]);

    $as()->getJson('/api/v1/collections')->assertForbidden();
    $as()->postJson("/api/v1/order-services/{$this->s->service->id}/collection", ['expectedAmount' => '5'])->assertForbidden();
});

it('n’engage la commande qu’une fois un montant déclaré ou validé', function (): void {
    $order = Order::factory()->create(['organization_id' => $this->s->org->id, 'currency_code' => 'CHF']);
    $service = OrderService::factory()->create(['order_id' => $order->id]);
    app(SaveCollection::class)->execute($service, ['expectedAmount' => '12.00'], new AuditContext($this->s->org->id, authUser()));
    $before = app(OrderContentEngagement::class)->engaged([$order->id]);
    app(DeclareCollection::class)->execute(new DeclareCollectionData($service->id, '5.00', 'cash', null, null, (string) Str::uuid(), null, null), new AuditContext($this->s->org->id));

    expect($before)->toBe([])->and(app(OrderContentEngagement::class)->engaged([$order->id]))->toBe([$order->id => true]);
});
