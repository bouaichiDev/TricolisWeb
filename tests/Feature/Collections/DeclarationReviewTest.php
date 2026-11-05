<?php

use App\Modules\Collections\Actions\DeclareCollection;
use App\Modules\Collections\DTOs\DeclareCollectionData;
use App\Modules\Collections\Models\CollectionDeclaration;
use App\Modules\Collections\Models\OrderServiceCollection;
use App\Modules\Collections\Services\CollectionTotals;
use App\Modules\Identity\Models\User;
use App\Modules\Orders\Models\OrderService;
use App\Modules\Organizations\Models\OrganizationUser;
use App\Modules\Statuses\Models\Status;
use App\Modules\Statuses\Services\StatusMachine;
use App\Shared\Enums\UserStatus;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Str;
use Tests\Support\Collections;

/**
 * Valider ou refuser une déclaration, au back-office : transitions du référentiel, une seule fois ; réglé quand le
 * **validé** couvre l'attendu ; un refus rend le montant à encaisser. Les totaux ne descendent jamais sous zéro.
 */
beforeEach(function (): void {
    $this->seed();
    $this->s = Collections::scenario();
    $this->api = fn () => $this->actingAs(authUser(), 'sanctum')->withHeaders(['X-Organization-Id' => $this->s->org->id]);
    $this->declare = fn (string $amount): CollectionDeclaration => app(DeclareCollection::class)->execute(new DeclareCollectionData(
        $this->s->service->id, $amount, 'cash', null, null, (string) Str::uuid(), $this->s->driver->id, null,
    ), new AuditContext($this->s->org->id));
    $this->totals = fn (): array => (array) CollectionTotals::of($this->s->collection->fresh());
});

it('valide une déclaration, une seule fois, et ne dit réglé que quand le validé couvre l’attendu', function (): void {
    $first = ($this->declare)('60.00');
    $second = ($this->declare)('40.00');

    ($this->api)()->postJson("/api/v1/collection-declarations/{$first->id}/validate")->assertOk()
        ->assertJsonPath('data.status', 'validated')->assertJsonPath('data.validatedBy', authUser()->id);
    expect(($this->totals)())->toMatchArray(['declared' => '40.00', 'validated' => '60.00', 'remaining' => '0.00', 'settled' => false])
        ->and($this->s->collection->fresh()->status)->toBe('pending');

    ($this->api)()->postJson("/api/v1/collection-declarations/{$first->id}/validate")->assertStatus(409);
    ($this->api)()->postJson("/api/v1/collection-declarations/{$second->id}/validate")->assertOk();

    expect(($this->totals)())->toMatchArray(['validated' => '100.00', 'remaining' => '0.00', 'settled' => true])
        ->and($this->s->collection->fresh()->status)->toBe('settled');
});

it('refuse une déclaration avec son motif : le montant redevient à encaisser', function (): void {
    $declaration = ($this->declare)('100.00');

    ($this->api)()->postJson("/api/v1/collection-declarations/{$declaration->id}/reject", [])->assertUnprocessable()->assertJsonValidationErrors('reason');
    ($this->api)()->postJson("/api/v1/collection-declarations/{$declaration->id}/reject", ['reason' => 'Chèque sans provision'])->assertOk()
        ->assertJsonPath('data.status', 'rejected')->assertJsonPath('data.rejectionReason', 'Chèque sans provision')->assertJsonPath('data.validatedAt', null);
    ($this->api)()->postJson("/api/v1/collection-declarations/{$declaration->id}/validate")->assertStatus(409);

    expect(($this->totals)())->toMatchArray(['declared' => '0.00', 'validated' => '0.00', 'remaining' => '100.00', 'settled' => false])
        ->and(($this->declare)('100.00')->status)->toBe('declared');
});

it('ne laisse pas valider sans référentiel : la transition doit exister', function (): void {
    $declaration = ($this->declare)('10.00');
    Status::where('source', 'collection_declaration')->where('code', 'validated')->delete();
    app(StatusMachine::class)->flush();

    ($this->api)()->postJson("/api/v1/collection-declarations/{$declaration->id}/validate")->assertStatus(409);
    expect($declaration->fresh()->status)->toBe('declared');
});

it('compte attendu, déclaré, validé et reste, sans reste négatif', function (): void {
    ($this->declare)('30.00');
    $validated = ($this->declare)('50.00');
    $rejected = ($this->declare)('20.00');
    ($this->api)()->postJson("/api/v1/collection-declarations/{$validated->id}/validate")->assertOk();
    ($this->api)()->postJson("/api/v1/collection-declarations/{$rejected->id}/reject", ['reason' => 'Erreur de saisie'])->assertOk();
    $before = ($this->totals)();
    // Un attendu abaissé hors de l'Action (correction en base) ne rend jamais un reste négatif.
    OrderServiceCollection::whereKey($this->s->collection->id)->update(['expected_amount' => '10.00']);

    expect($before)->toMatchArray(['expected' => '100.00', 'declared' => '30.00', 'validated' => '50.00', 'remaining' => '20.00', 'settled' => false])
        ->and(($this->totals)())->toMatchArray(['remaining' => '0.00', 'settled' => true]);
});

it('ne laisse trancher ni une autre organisation ni sans la permission', function (): void {
    $declaration = ($this->declare)('10.00');
    $foreign = OrderService::factory()->create();
    $collection = OrderServiceCollection::create(['organization_id' => $foreign->order->organization_id, 'order_service_id' => $foreign->id, 'expected_amount' => '10.00', 'currency_code' => 'MAD', 'status' => 'pending']);
    $other = CollectionDeclaration::create(['organization_id' => $collection->organization_id, 'order_service_collection_id' => $collection->id, 'amount' => '5.00', 'currency_code' => 'MAD',
        'method' => 'cash', 'declared_at' => now(), 'operation_id' => (string) Str::uuid(), 'status' => 'declared']);
    $user = User::factory()->create(['status' => UserStatus::ACTIVE]);
    OrganizationUser::create(['organization_id' => $this->s->org->id, 'user_id' => $user->id, 'is_owner' => false, 'is_primary' => true, 'status' => UserStatus::ACTIVE, 'joined_at' => now()]);

    ($this->api)()->postJson("/api/v1/collection-declarations/{$other->id}/validate")->assertNotFound();
    ($this->api)()->getJson("/api/v1/collection-declarations/{$other->id}")->assertNotFound();
    $this->actingAs($user, 'sanctum')->withHeaders(['X-Organization-Id' => $this->s->org->id])->postJson("/api/v1/collection-declarations/{$declaration->id}/validate")->assertForbidden();
    $listed = ($this->api)()->getJson('/api/v1/collection-declarations?status=declared')->assertOk()->json('data');

    expect($other->fresh()->status)->toBe('declared')->and($declaration->fresh()->status)->toBe('declared')
        ->and(collect($listed)->pluck('id')->all())->toBe([$declaration->id]);
});
