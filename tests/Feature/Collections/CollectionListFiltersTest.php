<?php

use App\Modules\Collections\Actions\SaveCollection;
use App\Modules\Orders\Enums\OrderServiceStatus;
use App\Modules\Orders\Models\Order;
use App\Modules\Orders\Models\OrderService;
use App\Modules\Organizations\Support\OrganizationClock;
use App\Modules\Providers\Models\Provider;
use App\Shared\Support\AuditContext;
use Tests\Support\Collections;

/**
 * La liste du back-office : filtres (client, commande, chauffeur, fournisseur, période, statut), signaux « en attente »,
 * « écart », « doublon possible », et les totaux de l'ensemble filtré, par devise.
 */
beforeEach(function (): void {
    $this->seed();
    $this->s = Collections::scenario();
    // Un second encaissement, hors tournée, sur une autre commande du même organisme, en EUR.
    $order = Order::factory()->forOrganization($this->s->org)->create(['currency_code' => 'EUR']);
    $this->other = OrderService::factory()->forOrder($order)->create();
    $this->otherCollection = app(SaveCollection::class)->execute($this->other, ['expectedAmount' => '50.00'], new AuditContext($this->s->org->id, authUser()));
    $this->ids = fn (string $query = ''): array => $this->actingAs(authUser(), 'sanctum')->withHeaders(['X-Organization-Id' => $this->s->org->id])
        ->getJson('/api/v1/collections?'.$query)->assertOk()->json('data.*.id');
    $this->summary = fn (string $query = ''): array => $this->actingAs(authUser(), 'sanctum')->withHeaders(['X-Organization-Id' => $this->s->org->id])
        ->getJson('/api/v1/collections/summary?'.$query)->assertOk()->json('data');
});

it('filtre par client, commande, chauffeur, fournisseur et statut', function (): void {
    $provider = Provider::factory()->create(['organization_id' => $this->s->org->id]);
    $this->s->tour->update(['provider_id' => $provider->id]);
    $mine = $this->s->collection->id;

    expect(($this->ids)("customerId={$this->s->service->order->customer_id}"))->toBe([$mine])
        ->and(($this->ids)("orderId={$this->other->order_id}"))->toBe([$this->otherCollection->id])
        ->and(($this->ids)("driverId={$this->s->driver->id}"))->toBe([$mine])
        ->and(($this->ids)("providerId={$provider->id}"))->toBe([$mine])
        ->and(($this->ids)('status=settled'))->toBe([]);

    $row = $this->actingAs(authUser(), 'sanctum')->withHeaders(['X-Organization-Id' => $this->s->org->id])
        ->getJson("/api/v1/collections/{$mine}")->assertOk()->json('data');
    expect($row['tour'])->toMatchArray(['id' => $this->s->tour->id, 'driverId' => $this->s->driver->id, 'providerId' => $provider->id, 'providerName' => $provider->name])
        ->and($row['orderService'])->toMatchArray(['orderId' => $this->s->service->order_id, 'customerId' => $this->s->service->order->customer_id]);
});

it('filtre par période de création ou de déclaration, en jours de l’organisation', function (): void {
    $this->travelTo(now()->addDays(3));
    Collections::declared($this->s, '10.00');
    // Le jour de l'organisation, pas celui d'UTC : à 23 h 30 UTC, Zurich est déjà demain.
    $today = OrganizationClock::today($this->s->org->id)->toDateString();

    expect(($this->ids)("periodField=declared_at&from={$today}&to={$today}"))->toBe([$this->s->collection->id])
        ->and(($this->ids)("periodField=created_at&from={$today}"))->toBe([])
        ->and(($this->ids)('periodField=created_at&to='.OrganizationClock::today($this->s->org->id)->subDays(3)->toDateString()))->toHaveCount(2);
});

it('signale en attente, écart et doublon possible, et filtre sur chacun', function (): void {
    Collections::declared($this->s, '20.00', 'cash', 'R-1');
    Collections::declared($this->s, '20.00', 'cash', 'R-1');
    $this->other->update(['status' => OrderServiceStatus::COMPLETED]);

    expect(($this->ids)('pendingReview=1'))->toBe([$this->s->collection->id])
        ->and(($this->ids)('possibleDuplicate=1'))->toBe([$this->s->collection->id])
        ->and(($this->ids)('gap=1'))->toBe([$this->otherCollection->id]);
    $rows = collect($this->actingAs(authUser(), 'sanctum')->withHeaders(['X-Organization-Id' => $this->s->org->id])->getJson('/api/v1/collections')->json('data'))->keyBy('id');
    expect($rows[$this->s->collection->id]['flags'])->toBe(['pendingReview' => true, 'gap' => false, 'possibleDuplicate' => true])
        ->and($rows[$this->otherCollection->id]['flags'])->toBe(['pendingReview' => false, 'gap' => true, 'possibleDuplicate' => false]);
});

it('totalise l’ensemble filtré par devise, sans jamais les mélanger', function (): void {
    $validated = Collections::declared($this->s, '30.00');
    Collections::declared($this->s, '25.00');
    $rejected = Collections::declared($this->s, '45.00');
    $api = $this->actingAs(authUser(), 'sanctum')->withHeaders(['X-Organization-Id' => $this->s->org->id]);
    $api->postJson("/api/v1/collection-declarations/{$validated->id}/validate")->assertOk();
    $api->postJson("/api/v1/collection-declarations/{$rejected->id}/reject", ['reason' => 'Erreur'])->assertOk();

    expect(($this->summary)())->toMatchArray(['count' => 2, 'pendingReview' => 1, 'gaps' => 0, 'totals' => [
        ['currencyCode' => 'CHF', 'count' => 1, 'expected' => '100.00', 'declared' => '25.00', 'validated' => '30.00', 'remaining' => '45.00'],
        ['currencyCode' => 'EUR', 'count' => 1, 'expected' => '50.00', 'declared' => '0.00', 'validated' => '0.00', 'remaining' => '50.00'],
    ]])->and(($this->summary)("orderId={$this->other->order_id}")['totals'])->toHaveCount(1);
});
