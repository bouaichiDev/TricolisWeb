<?php

use App\Modules\Audit\Models\AuditLog;
use App\Modules\Customers\Models\Customer;
use App\Modules\Identity\Models\Permission;
use App\Modules\Identity\Models\Role;
use App\Modules\Identity\Models\RolePermission;
use App\Modules\Orders\Models\OrderLine;
use App\Modules\Organizations\Models\Organization;
use App\Modules\Packages\Models\Package;
use App\Modules\Packages\Models\PackageOrderLine;
use App\Modules\Receptions\Actions\ReportReceptionException;
use App\Modules\Receptions\Models\ExceptionalCreation;
use App\Modules\Receptions\Models\Reception;
use App\Modules\Receptions\Models\ReceptionPackage;
use App\Shared\Support\AuditContext;
use Database\Seeders\RoleSeeder;
use Illuminate\Support\Facades\Storage;
use Tests\Support\Receptions;

/**
 * Association exceptionnelle (écart 4, C10) : un colis existant rejoint une réception
 * hors import, sous contrôle — même organisation et même client, réception ouverte,
 * colis ni déjà dans la réception ni attendu dans une autre encore ouverte. Droit
 * `packages.link_order_exceptional`, motif, audit `package.linked_exceptionally`.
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
    // Un colis IKEA d'une réception précédente, clôturée partiellement : il arrive enfin.
    $this->previous = Receptions::reception($this->r->reception->customer, $this->r->depot, '40000', ['LATE-1']);
    $this->previous->forceFill(['status' => 'partial', 'closed_at' => now()])->save();
    $this->url = "/api/v1/receptions/{$this->r->reception->id}/exceptional-links";
    $this->payload = fn (array $overrides = []): array => ['packageBarcode' => 'LATE-1', 'reason' => 'Arrivé avec le camion suivant', ...$overrides];
});

it('refuse sans le droit dédié, ou sans motif', function (): void {
    ($this->agent)()->postJson($this->url, ($this->payload)())->assertForbidden();
    ($this->admin)()->postJson($this->url, ($this->payload)(['reason' => ' ']))->assertUnprocessable()->assertJsonValidationErrors('reason');

    expect(ExceptionalCreation::count())->toBe(0);
});

it('associe le colis à la réception, attendu, tracé et audité', function (): void {
    ($this->grant)('packages.link_order_exceptional');
    $package = Package::where('barcode', 'LATE-1')->sole();

    ($this->agent)()->postJson($this->url, ($this->payload)())->assertCreated()
        ->assertJsonPath('data.barcode', 'LATE-1')->assertJsonPath('data.presence', 'expected');

    expect(ReceptionPackage::where('reception_id', $this->r->reception->id)->where('package_id', $package->id)->exists())->toBeTrue()
        ->and($package->fresh()->order_id)->toBe($package->order_id)
        ->and(ExceptionalCreation::sole()->kind->value)->toBe('package_link');

    $audit = AuditLog::where('action', 'package.linked_exceptionally')->sole();
    expect($audit->entity_id)->toBe($package->id)->and($audit->new_values)->toMatchArray(['receptionId' => $this->r->reception->id, 'reason' => 'Arrivé avec le camion suivant']);
});

it('affecte en plus une ligne de la commande du colis, dans la quantité commandée', function (): void {
    $package = Package::where('barcode', 'LATE-1')->sole();
    $line = OrderLine::factory()->create(['order_id' => $package->order_id, 'quantity' => 2]);

    ($this->admin)()->postJson($this->url, ($this->payload)(['orderLineId' => $line->id, 'quantity' => 3]))
        ->assertUnprocessable()->assertJsonValidationErrors('quantity');
    ($this->admin)()->postJson($this->url, ($this->payload)(['orderLineId' => $line->id, 'quantity' => 2]))->assertCreated();

    expect(PackageOrderLine::where('package_id', $package->id)->where('order_line_id', $line->id)->value('quantity'))->toEqual('2.000');
});

it('refuse un colis inconnu, d’un autre client, déjà dans la réception ou attendu ailleurs', function (string $barcode): void {
    if ($barcode === 'FOREIGN-ORG') {
        $customer = Customer::factory()->create(['organization_id' => Organization::factory()->create()->id]);
        Receptions::reception($customer, $this->r->depot, '1', ['FOREIGN-ORG']);
    }

    ($this->admin)()->postJson($this->url, ($this->payload)(['packageBarcode' => $barcode]))
        ->assertUnprocessable()->assertJsonValidationErrors('packageBarcode');

    expect(ExceptionalCreation::count())->toBe(0);
})->with([
    'inconnu' => ['NOPE'],
    'autre organisation' => ['FOREIGN-ORG'],
    'autre client' => ['OTHER-1'],
    'déjà dans la réception' => ['B-1'],
    'attendu dans une réception ouverte' => ['F-1'],
]);

it('refuse dans une réception clôturée, et cache une réception d’une autre organisation', function (): void {
    $this->r->reception->forceFill(['status' => 'closed', 'closed_at' => now()])->save();
    ($this->admin)()->postJson($this->url, ($this->payload)())->assertUnprocessable()->assertJsonValidationErrors('reception');

    $foreign = Reception::factory()->create(['organization_id' => Organization::factory()->create()->id]);
    ($this->admin)()->postJson("/api/v1/receptions/{$foreign->id}/exceptional-links", ($this->payload)())->assertNotFound();

    expect(ExceptionalCreation::count())->toBe(0);
});

it('résout le colis inconnu signalé : le code lu était un colis existant', function (): void {
    $exception = app(ReportReceptionException::class)
        ->execute($this->r->reception, 'LATE-1', null, new AuditContext($this->r->organizationId, $this->r->agent))['exception'];

    ($this->admin)()->postJson($this->url, ($this->payload)(['receptionExceptionId' => $exception->id]))->assertCreated();

    expect($exception->fresh()->resolution)->toBe('exceptional_creation')
        ->and(ExceptionalCreation::sole()->reception_exception_id)->toBe($exception->id);
});
