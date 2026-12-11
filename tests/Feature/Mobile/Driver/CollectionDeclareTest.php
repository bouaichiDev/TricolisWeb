<?php

use App\Modules\Audit\Models\AuditLog;
use App\Modules\Collections\Models\CollectionDeclaration;
use App\Modules\Identity\Models\Permission;
use App\Modules\Identity\Models\Role;
use App\Modules\Identity\Models\RolePermission;
use App\Modules\Mobile\Actions\ProvisionMobileRoles;
use App\Modules\Mobile\Models\MobileOperation;
use App\Modules\Organizations\Models\Organization;
use App\Modules\Tours\Enums\TourStopStatus;
use App\Modules\Tours\Models\TourStop;
use Tests\Support\Collections;
use Tests\Support\MobileUsers;

/**
 * `tour.collection.declare` : le chauffeur déclare ce qu'il a encaissé, jamais au-delà du reste, sur un service de son
 * arrêt atteint. Une déclaration n'est jamais servie comme validée.
 */
beforeEach(function (): void {
    $this->seed();
    $this->s = Collections::scenario();
    $this->headers = MobileUsers::headers($this, 'chauffeur@depot.test');
    $this->push = fn (array $operations, ?array $headers = null): array => $this->withHeaders($headers ?? $this->headers)
        ->postJson('/api/v1/mobile/sync/operations', ['protocol' => 1, 'operations' => $operations])->assertOk()->json('results');
    $this->collectionOf = static fn (array $stop): ?array => collect($stop['services'])->firstWhere('id', test()->s->service->id)['collection'];
});

it('accepte deux déclarations qui restent dans l’attendu, sans rien valider', function (): void {
    [$first] = ($this->push)([Collections::declare($this->s, ['amount' => 40, 'reference' => 'TPE-1'])]);
    [$second] = ($this->push)([Collections::declare($this->s, ['amount' => '60.00', 'method' => 'card_terminal'])]);

    expect($first['result'])->toBe('accepted')->and($second['result'])->toBe('accepted')
        ->and(($this->collectionOf)($second['data']))->toMatchArray(['expected' => 100.0, 'declared' => 100.0, 'validated' => 0.0, 'remaining' => 0.0, 'settled' => false])
        ->and(CollectionDeclaration::orderBy('amount')->get()->map->only(['amount', 'method', 'status', 'currency_code', 'driver_id'])->all())->toBe([
            ['amount' => '40.00', 'method' => 'cash', 'status' => 'declared', 'currency_code' => 'CHF', 'driver_id' => $this->s->driver->id],
            ['amount' => '60.00', 'method' => 'card_terminal', 'status' => 'declared', 'currency_code' => 'CHF', 'driver_id' => $this->s->driver->id],
        ])
        ->and(AuditLog::where('action', 'collection_declaration.declared')->pluck('entity_type')->all())->toBe(['collection_declaration', 'collection_declaration']);
});

it('rejoue la même opération sans rien réécrire, et la colonne unique tient même sans journal', function (): void {
    $operation = Collections::declare($this->s);
    [$first] = ($this->push)([$operation]);
    [$again] = ($this->push)([$operation]);
    MobileOperation::query()->delete();
    [$orphan] = ($this->push)([$operation]);

    // Le journal JSON réordonne les clés imbriquées : même contenu.
    expect($again)->toEqual($first)->and(CollectionDeclaration::count())->toBe(1)
        ->and($orphan['result'])->toBe('retry')->and(CollectionDeclaration::count())->toBe(1);
});

it('refuse en conflit ce qui dépasse le reste, sans rien écrire ni plafonner', function (): void {
    ($this->push)([Collections::declare($this->s, ['amount' => 40])]);
    [$over] = ($this->push)([Collections::declare($this->s, ['amount' => 60.01])]);

    expect($over['result'])->toBe('conflict')->and($over['message'])->toContain('dépasse le reste à encaisser (60.00 CHF)')
        ->and($over['current']['collection'])->toMatchArray(['remaining' => 60.0, 'declared' => 40.0])
        ->and(CollectionDeclaration::count())->toBe(1)->and(CollectionDeclaration::sole()->amount)->toBe('40.00')
        ->and(AuditLog::where('action', 'mobile_operation.rejected')->sole()->new_values['fields'])->toMatchArray(['amount' => 60.01, 'method' => 'cash']);
});

it('refuse un autre chauffeur de la même organisation', function (): void {
    MobileUsers::driver($this->s->org, 'autre@depot.test');
    [$result] = ($this->push)([Collections::declare($this->s)], MobileUsers::headers($this, 'autre@depot.test'));

    expect($result['result'])->toBe('rejected')->and($result['code'])->toBe('not_found')->and(CollectionDeclaration::count())->toBe(0);
});

it('refuse le chauffeur d’une autre organisation', function (): void {
    $other = Organization::factory()->create();
    app(ProvisionMobileRoles::class)->execute($other->id);
    MobileUsers::driver($other, 'ailleurs@depot.test');
    [$result] = ($this->push)([Collections::declare($this->s)], MobileUsers::headers($this, 'ailleurs@depot.test'));

    expect($result['result'])->toBe('rejected')->and($result['code'])->toBe('not_found')->and(CollectionDeclaration::count())->toBe(0);
});

it('refuse sans encaissement prévu sur le service', function (): void {
    $this->s->collection->delete();
    [$result] = ($this->push)([Collections::declare($this->s)]);

    expect($result['code'])->toBe('not_found')->and($result['message'])->toContain('Aucun encaissement');
});

it('refuse une déclaration mal formée ou dans une autre devise', function (array $payload, string $field): void {
    [$result] = ($this->push)([Collections::declare($this->s, $payload)]);

    expect($result['result'])->toBe('rejected')->and($result['code'])->toBe('invalid')->and($result['errors'])->toHaveKey($field)
        ->and(CollectionDeclaration::count())->toBe(0);
})->with([
    'montant nul' => [['amount' => 0], 'amount'],
    'montant négatif' => [['amount' => -5], 'amount'],
    'trois décimales' => [['amount' => '10.001'], 'amount'],
    'moyen non configuré' => [['method' => 'bitcoin'], 'method'],
    'autre devise' => [['currency' => 'EUR'], 'currency'],
]);

it('refuse sans le droit de déclarer', function (): void {
    $role = Role::where('organization_id', $this->s->org->id)->where('code', ProvisionMobileRoles::DRIVER_CODE)->sole();
    RolePermission::where('role_id', $role->id)->where('permission_id', Permission::where('code', 'collections.declare')->value('id'))->delete();
    [$result] = ($this->push)([Collections::declare($this->s)], MobileUsers::headers($this, 'chauffeur@depot.test'));

    expect($result['code'])->toBe('forbidden')->and(CollectionDeclaration::count())->toBe(0);
});

it('refuse avant l’arrivée, ou sur un autre arrêt que celui du service', function (): void {
    $other = TourStop::factory()->forTour($this->s->tour)->atSequence(9)->create();
    [$elsewhere] = ($this->push)([Collections::declare($this->s, ['stopId' => $other->id])]);
    $this->s->stop->update(['status' => TourStopStatus::PENDING->value]);
    [$early] = ($this->push)([Collections::declare($this->s)]);

    expect($elsewhere['code'])->toBe('not_found')->and($early['code'])->toBe('invalid')->and(CollectionDeclaration::count())->toBe(0);
});

it('ne sert jamais une déclaration hors ligne comme validée, et sert moyens et droit au chauffeur', function (): void {
    ($this->push)([Collections::declare($this->s, ['amount' => 100])]);
    $page = $this->withHeaders($this->headers)->getJson('/api/v1/mobile/sync/bootstrap?scope=driver')->assertOk()->json();
    $collection = ($this->collectionOf)(collect($page['entities']['tourStops'])->firstWhere('id', $this->s->stop->id));

    expect($collection)->toMatchArray(['currency' => 'CHF', 'beneficiary' => 'IKEA Suisse SA', 'reference' => 'FACT-1', 'validated' => 0.0, 'remaining' => 0.0, 'settled' => false])
        ->and($collection['declarations'][0])->toMatchArray(['amount' => 100.0, 'method' => 'cash', 'status' => 'declared'])
        ->and($page['referentials']['settings']['collection'])->toMatchArray([
            'methods' => [['code' => 'cash', 'label' => 'Espèces'], ['code' => 'card_terminal', 'label' => 'Terminal de paiement'], ['code' => 'cheque', 'label' => 'Chèque']],
            'statuses' => ['declared' => 'declared', 'validated' => 'validated', 'rejected' => 'rejected'], 'canDeclare' => true,
        ]);
});
