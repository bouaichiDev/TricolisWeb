<?php

use App\Modules\Collections\Services\CollectionTotals;
use Tests\Support\Collections;

/**
 * Montants cohérents (le refusé ne compte jamais, reste = attendu − validé − déclaré, jamais négatif), refus tracé (qui,
 * quand, motif), droits séparés (voir, fixer l'attendu, trancher), et l'histoire complète d'un encaissement.
 */
beforeEach(function (): void {
    $this->seed();
    $this->s = Collections::scenario();
    $this->api = fn ($user = null) => $this->actingAs($user ?? authUser(), 'sanctum')->withHeaders(['X-Organization-Id' => $this->s->org->id]);
});

it('tient des montants cohérents sur un encaissement partiel, refusé compris', function (): void {
    $validated = Collections::declared($this->s, '30.00');
    $rejected = Collections::declared($this->s, '50.00');
    Collections::declared($this->s, '15.50');
    ($this->api)()->postJson("/api/v1/collection-declarations/{$validated->id}/validate")->assertOk();
    ($this->api)()->postJson("/api/v1/collection-declarations/{$rejected->id}/reject", ['reason' => 'Billet douteux'])->assertOk();

    ($this->api)()->getJson("/api/v1/collections/{$this->s->collection->id}")->assertOk()
        ->assertJsonPath('data.totals', ['expected' => '100.00', 'declared' => '15.50', 'validated' => '30.00', 'rejected' => '50.00', 'remaining' => '54.50', 'settled' => false])
        ->assertJsonPath('data.flags.pendingReview', true)->assertJsonPath('data.currencyCode', 'CHF')
        ->assertJsonPath('data.declarations.0.currencyCode', 'CHF');
    // Le refusé redevient à encaisser : on peut redéclarer jusqu'au reste, pas au-delà.
    expect(Collections::declared($this->s, '54.50')->status)->toBe('declared')
        ->and(CollectionTotals::of($this->s->collection->fresh())->remaining)->toBe('0.00');
});

it('trace qui a refusé et quand, motif exigé, et ne retranche jamais deux fois', function (): void {
    $declaration = Collections::declared($this->s, '20.00');
    $this->travelTo(now()->addMinutes(5));

    ($this->api)()->postJson("/api/v1/collection-declarations/{$declaration->id}/reject", ['reason' => ''])->assertUnprocessable();
    ($this->api)()->postJson("/api/v1/collection-declarations/{$declaration->id}/reject", ['reason' => 'Chèque non signé'])->assertOk()
        ->assertJsonPath('data.rejectedBy', authUser()->id)->assertJsonPath('data.rejectedByName', authUser()->fullName())
        ->assertJsonPath('data.rejectedAt', now()->toIso8601String())->assertJsonPath('data.validatedBy', null);
    ($this->api)()->postJson("/api/v1/collection-declarations/{$declaration->id}/reject", ['reason' => 'Encore'])->assertStatus(409);
    ($this->api)()->postJson("/api/v1/collection-declarations/{$declaration->id}/validate")->assertStatus(409);

    expect($declaration->fresh()->only(['status', 'rejected_by', 'rejection_reason']))
        ->toBe(['status' => 'rejected', 'rejected_by' => authUser()->id, 'rejection_reason' => 'Chèque non signé']);
});

it('sépare voir, fixer l’attendu et trancher', function (): void {
    $declaration = Collections::declared($this->s, '10.00');
    $viewer = Collections::member($this->s, ['collections.view']);
    $manager = Collections::member($this->s, ['collections.view', 'collections.manage']);
    $validator = Collections::member($this->s, ['collections.view', 'collections.validate']);
    $driverOnly = Collections::member($this->s, ['collections.declare']);
    $save = "/api/v1/order-services/{$this->s->service->id}/collection";

    ($this->api)($driverOnly)->getJson('/api/v1/collections')->assertForbidden();
    ($this->api)($viewer)->getJson('/api/v1/collections')->assertOk();
    ($this->api)($viewer)->getJson("/api/v1/collections/{$this->s->collection->id}/history")->assertOk();
    ($this->api)($viewer)->postJson($save, ['expectedAmount' => '120'])->assertForbidden();
    ($this->api)($viewer)->postJson("/api/v1/collection-declarations/{$declaration->id}/validate")->assertForbidden();
    ($this->api)($manager)->postJson("/api/v1/collection-declarations/{$declaration->id}/validate")->assertForbidden();
    ($this->api)($manager)->postJson($save, ['expectedAmount' => '120'])->assertOk();
    ($this->api)($validator)->postJson($save, ['expectedAmount' => '130'])->assertForbidden();
    ($this->api)($validator)->postJson("/api/v1/collection-declarations/{$declaration->id}/validate")->assertOk()->assertJsonPath('data.validatedBy', $validator->id);
});

it('rend l’histoire complète : attendu posé et corrigé, déclarations, validation et refus, avec avant / après', function (): void {
    // Une seconde entre deux gestes : l'ordre de l'audit est celui de l'horloge.
    $tick = fn () => $this->travel(1)->seconds();
    $tick();
    $kept = Collections::declared($this->s, '40.00');
    $tick();
    $refused = Collections::declared($this->s, '10.00', 'cheque', 'CHQ-9');
    $tick();
    ($this->api)()->postJson("/api/v1/order-services/{$this->s->service->id}/collection", ['expectedAmount' => '90'])->assertOk();
    $tick();
    ($this->api)()->postJson("/api/v1/collection-declarations/{$kept->id}/validate")->assertOk();
    $tick();
    ($this->api)()->postJson("/api/v1/collection-declarations/{$refused->id}/reject", ['reason' => 'Sans provision'])->assertOk();

    $history = collect(($this->api)()->getJson("/api/v1/collections/{$this->s->collection->id}/history")->assertOk()->json('data'));
    $updated = $history->firstWhere('action', 'collection.updated');
    $rejected = $history->firstWhere('action', 'collection_declaration.rejected');

    expect($history->pluck('action')->all())->toBe(['collection.created', 'collection_declaration.declared', 'collection_declaration.declared',
        'collection.updated', 'collection_declaration.validated', 'collection_declaration.rejected'])
        ->and($updated['oldValues']['expected_amount'])->toBe('100.00')->and($updated['newValues']['expected_amount'])->toBe('90.00')
        ->and($updated['userName'])->toBe(authUser()->fullName())
        ->and($rejected['oldValues']['status'])->toBe('declared')
        ->and($rejected['newValues'])->toMatchArray(['status' => 'rejected', 'rejection_reason' => 'Sans provision', 'rejected_by' => authUser()->id, 'amount' => '10.00'])
        ->and($history->firstWhere('action', 'collection_declaration.validated')['newValues'])->toMatchArray(['status' => 'validated', 'validated_by' => authUser()->id]);
});
