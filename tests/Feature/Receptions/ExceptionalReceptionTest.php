<?php

use App\Modules\Audit\Models\AuditLog;
use App\Modules\Customers\Models\Customer;
use App\Modules\Identity\Models\Permission;
use App\Modules\Identity\Models\Role;
use App\Modules\Identity\Models\RolePermission;
use App\Modules\Organizations\Models\Organization;
use App\Modules\Receptions\Models\ExceptionalCreation;
use App\Modules\Receptions\Models\Reception;
use Database\Seeders\RoleSeeder;
use Illuminate\Support\Facades\Storage;
use Tests\Support\Receptions;

/**
 * Réception exceptionnelle (écart 4, C3/C4) : les réceptions naissent de l'import ;
 * celle-ci, pour un transport non annoncé, exige `receptions.create_exceptional`, un
 * motif, un client et un dépôt servis de l'organisation. Transport entrant tracé dans
 * `exceptional_creations` (aucun ALTER), audit `reception.created_exceptionally`.
 */
beforeEach(function (): void {
    Storage::fake('local');
    $this->seed();
    $this->r = Receptions::scenario();
    $this->as = fn ($user) => $this->actingAs($user)->withHeaders(['X-Organization-Id' => $this->r->organizationId]);
    $this->agent = fn () => ($this->as)($this->r->agent);
    $this->admin = fn () => ($this->as)(authUser());
    $this->grant = function (string ...$codes): void {
        $role = Role::where('organization_id', $this->r->organizationId)->where('code', RoleSeeder::DEPOT_AGENT_CODE)->sole();
        foreach ($codes as $code) {
            RolePermission::firstOrCreate(['role_id' => $role->id, 'permission_id' => Permission::where('code', $code)->value('id')]);
        }
    };
    $this->customer = $this->r->reception->customer;
    $this->payload = fn (array $overrides = []): array => [
        'customerId' => $this->customer->id, 'depotId' => $this->r->depot->id, 'reason' => 'Camion non annoncé par le fournisseur',
        'incomingTransport' => ['truckPlate' => 'VD 123 456', 'driverName' => 'Jean Martin', 'carrier' => 'Transports Alpins'],
        ...$overrides,
    ];
});

it('sème les trois droits, donnés à l’administrateur et pas à l’agent de dépôt', function (): void {
    $codes = fn (string $role) => Role::where('organization_id', $this->r->organizationId)->where('code', $role)->sole()->permissions()->pluck('code')->all();
    $rights = ['receptions.create_exceptional', 'packages.create_exceptional', 'packages.link_order_exceptional'];

    expect(Permission::whereIn('code', $rights)->count())->toBe(3)
        ->and($codes('admin'))->toContain(...$rights)
        ->and(array_intersect($codes(RoleSeeder::DEPOT_AGENT_CODE), $rights))->toBe([]);
});

it('refuse sans le droit dédié, et ne crée rien', function (): void {
    ($this->agent)()->postJson('/api/v1/receptions/exceptional', ($this->payload)())->assertForbidden();

    expect(ExceptionalCreation::count())->toBe(0)->and(Reception::count())->toBe(3);
});

it('exige un motif', function (?string $reason): void {
    ($this->admin)()->postJson('/api/v1/receptions/exceptional', ($this->payload)(['reason' => $reason]))
        ->assertUnprocessable()->assertJsonValidationErrors('reason');

    expect(Reception::count())->toBe(3);
})->with(['absent' => [null], 'trop court' => ['ok']]);

it('crée la réception attendue, trace le transport entrant et l’audite', function (): void {
    $id = ($this->admin)()->postJson('/api/v1/receptions/exceptional', ($this->payload)(['externalNumber' => 'HORS-1']))
        ->assertCreated()->assertJsonPath('data.externalNumber', 'HORS-1')->assertJsonPath('data.status', 'expected')
        ->assertJsonPath('data.counts.total', 0)->json('data.id');

    $creation = ExceptionalCreation::sole();
    expect($creation->kind->value)->toBe('reception')->and($creation->subject_type)->toBe('reception')->and($creation->subject_id)->toBe($id)
        ->and($creation->reception_id)->toBe($id)->and($creation->created_by)->toBe(authUser()->id)
        ->and($creation->incoming_transport)->toEqual(['truckPlate' => 'VD 123 456', 'driverName' => 'Jean Martin', 'carrier' => 'Transports Alpins']);

    $audit = AuditLog::where('action', 'reception.created_exceptionally')->sole();
    expect($audit->entity_type)->toBe('reception')->and($audit->entity_id)->toBe($id)
        ->and($audit->new_values)->toMatchArray(['reason' => 'Camion non annoncé par le fournisseur', 'externalNumber' => 'HORS-1']);

    ($this->admin)()->getJson("/api/v1/receptions/{$id}/exceptional-creations")->assertOk()->assertJsonCount(1, 'data')
        ->assertJsonPath('data.0.kind', 'reception')->assertJsonPath('data.0.incomingTransport.truckPlate', 'VD 123 456');
});

it('numérote une réception sans numéro, et refuse un numéro déjà pris chez le client', function (): void {
    ($this->admin)()->postJson('/api/v1/receptions/exceptional', ($this->payload)(['incomingTransport' => null]))
        ->assertCreated()->assertJsonPath('data.externalNumber', 'EXC-'.now()->format('Ymd').'-1');
    ($this->admin)()->postJson('/api/v1/receptions/exceptional', ($this->payload)())
        ->assertCreated()->assertJsonPath('data.externalNumber', 'EXC-'.now()->format('Ymd').'-2');

    ($this->admin)()->postJson('/api/v1/receptions/exceptional', ($this->payload)(['externalNumber' => '45879']))
        ->assertUnprocessable()->assertJsonValidationErrors('externalNumber');

    expect(ExceptionalCreation::first()->incoming_transport)->toBeNull();
});

it('refuse un client d’une autre organisation et un dépôt que l’auteur ne sert pas', function (): void {
    ($this->grant)('receptions.create_exceptional');
    $foreign = Customer::factory()->create(['organization_id' => Organization::factory()->create()->id]);

    ($this->agent)()->postJson('/api/v1/receptions/exceptional', ($this->payload)(['customerId' => $foreign->id]))
        ->assertUnprocessable()->assertJsonValidationErrors('customerId');
    ($this->agent)()->postJson('/api/v1/receptions/exceptional', ($this->payload)(['depotId' => $this->r->foreignReception->depot_id]))
        ->assertUnprocessable()->assertJsonValidationErrors('depotId');
    ($this->agent)()->postJson('/api/v1/receptions/exceptional', ($this->payload)())->assertCreated();

    expect(ExceptionalCreation::count())->toBe(1);
});

it('cache l’historique d’une réception hors périmètre ou d’une autre organisation', function (): void {
    ($this->agent)()->getJson("/api/v1/receptions/{$this->r->foreignReception->id}/exceptional-creations")->assertNotFound();
    $foreign = Reception::factory()->create(['organization_id' => Organization::factory()->create()->id]);

    ($this->admin)()->getJson("/api/v1/receptions/{$foreign->id}/exceptional-creations")->assertNotFound();
});
