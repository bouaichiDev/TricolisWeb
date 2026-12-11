<?php

use App\Modules\Audit\Models\AuditLog;
use App\Modules\Identity\Models\Permission;
use App\Modules\Identity\Models\Role;
use App\Modules\Identity\Models\RolePermission;
use App\Modules\Orders\Enums\OrderStatus;
use App\Modules\Orders\Models\Order;
use App\Modules\Organizations\Models\Organization;
use App\Modules\Packages\Models\Package;
use App\Modules\Receptions\Actions\ReportReceptionException;
use App\Modules\Receptions\Models\ExceptionalCreation;
use App\Modules\Receptions\Models\Reception;
use App\Modules\Receptions\Models\ReceptionPackage;
use App\Shared\Support\AuditContext;
use Database\Seeders\RoleSeeder;
use Illuminate\Support\Facades\Storage;
use Tests\Support\Receptions;

/**
 * Colis exceptionnel (écart 4, C8) : un colis physique sans fiche, créé au back-office
 * seulement, dans une commande existante du client de la réception ; droit
 * `packages.create_exceptional`, motif, code unique. Il peut résoudre un colis inconnu
 * signalé (écart 2) dans la même transaction. Le scan, lui, ne crée jamais rien.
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
    $this->order = Package::where('barcode', 'B-1')->sole()->order;
    $this->url = "/api/v1/receptions/{$this->r->reception->id}/exceptional-packages";
    $this->payload = fn (array $overrides = []): array => ['orderId' => $this->order->id, 'barcode' => 'NEW-1', 'reason' => 'Colis arrivé sans fiche', 'description' => 'Carton', ...$overrides];
    $this->report = fn (string $code) => app(ReportReceptionException::class)
        ->execute($this->r->reception, $code, 'Sans étiquette', new AuditContext($this->r->organizationId, $this->r->agent))['exception'];
});

it('refuse sans le droit dédié, ou sans motif', function (): void {
    ($this->agent)()->postJson($this->url, ($this->payload)())->assertForbidden();
    ($this->admin)()->postJson($this->url, ($this->payload)(['reason' => '']))->assertUnprocessable()->assertJsonValidationErrors('reason');

    expect(Package::where('barcode', 'NEW-1')->exists())->toBeFalse()->and(ExceptionalCreation::count())->toBe(0);
});

it('crée le colis dans la commande, attendu dans la réception, tracé et audité', function (): void {
    ($this->grant)('packages.create_exceptional');

    ($this->agent)()->postJson($this->url, ($this->payload)())->assertCreated()
        ->assertJsonPath('data.barcode', 'NEW-1')->assertJsonPath('data.presence', 'expected')
        ->assertJsonPath('data.status', 'pending')->assertJsonPath('data.orderNumber', $this->order->order_number);

    $package = Package::where('barcode', 'NEW-1')->sole();
    $creation = ExceptionalCreation::sole();
    expect($package->order_id)->toBe($this->order->id)->and($this->order->fresh()->package_count)->toBe(3)
        ->and(ReceptionPackage::where('reception_id', $this->r->reception->id)->where('package_id', $package->id)->exists())->toBeTrue()
        ->and($creation->kind->value)->toBe('package')->and($creation->subject_id)->toBe($package->id)
        ->and($creation->reason)->toBe('Colis arrivé sans fiche')->and($creation->created_by)->toBe($this->r->agent->id);

    $audit = AuditLog::where('action', 'package.created_exceptionally')->sole();
    expect($audit->entity_type)->toBe('package')->and($audit->entity_id)->toBe($package->id)
        ->and($audit->new_values)->toMatchArray(['receptionId' => $this->r->reception->id, 'barcode' => 'NEW-1', 'reason' => 'Colis arrivé sans fiche']);

    ($this->agent)()->getJson("/api/v1/receptions/{$this->r->reception->id}/exceptional-creations")->assertOk()
        ->assertJsonPath('data.0.kind', 'package')->assertJsonPath('data.0.barcode', 'NEW-1');
});

it('refuse un code-barres existant, une commande d’un autre client ou close', function (array $overrides, string $field): void {
    if (($overrides['orderId'] ?? null) === 'other') {
        $overrides['orderId'] = Package::where('barcode', 'OTHER-1')->sole()->order_id;
    }
    if (($overrides['orderId'] ?? null) === 'cancelled') {
        $overrides['orderId'] = Order::factory()->withStatus(OrderStatus::CANCELLED)
            ->create(['organization_id' => $this->r->organizationId, 'customer_id' => $this->order->customer_id])->id;
    }

    ($this->admin)()->postJson($this->url, ($this->payload)($overrides))->assertUnprocessable()->assertJsonValidationErrors($field);

    expect(ExceptionalCreation::count())->toBe(0)->and(Package::where('barcode', 'NEW-1')->exists())->toBeFalse();
})->with([
    'code déjà porté' => [['barcode' => 'OTHER-1'], 'barcode'],
    'commande d’un autre client' => [['orderId' => 'other'], 'orderId'],
    'commande annulée' => [['orderId' => 'cancelled'], 'orderId'],
]);

it('refuse dans une réception clôturée', function (): void {
    $this->r->reception->forceFill(['status' => 'closed', 'closed_at' => now()])->save();

    ($this->admin)()->postJson($this->url, ($this->payload)())->assertUnprocessable()->assertJsonValidationErrors('reception');

    expect(Package::where('barcode', 'NEW-1')->exists())->toBeFalse();
});

it('cache les réceptions hors dépôt et d’une autre organisation', function (): void {
    ($this->grant)('packages.create_exceptional');
    ($this->agent)()->postJson("/api/v1/receptions/{$this->r->foreignReception->id}/exceptional-packages", ($this->payload)())->assertNotFound();
    $foreign = Reception::factory()->create(['organization_id' => Organization::factory()->create()->id]);

    ($this->admin)()->postJson("/api/v1/receptions/{$foreign->id}/exceptional-packages", ($this->payload)())->assertNotFound();
});

it('résout le colis inconnu signalé dans la même transaction', function (): void {
    $exception = ($this->report)('NEW-1');

    ($this->admin)()->postJson($this->url, ($this->payload)(['receptionExceptionId' => $exception->id]))->assertCreated();

    $fresh = $exception->fresh();
    expect($fresh->status)->toBe('resolved')->and($fresh->resolution)->toBe('exceptional_creation')
        ->and(ExceptionalCreation::sole()->reception_exception_id)->toBe($exception->id)
        ->and(AuditLog::where('action', 'reception_exception.resolved')->count())->toBe(1);

    ($this->admin)()->postJson($this->url, ($this->payload)(['barcode' => 'NEW-1', 'receptionExceptionId' => $exception->id]))
        ->assertUnprocessable()->assertJsonValidationErrors('receptionExceptionId');
});

it('honore un signalement déjà décidé « création exceptionnelle à faire », mais pas un autre traitement', function (): void {
    $todo = ($this->report)('NEW-1');
    $returned = ($this->report)('NEW-2');
    ($this->admin)()->postJson("/api/v1/receptions/{$this->r->reception->id}/exceptions/{$todo->id}/resolve", ['outcome' => 'exceptional_creation'])->assertOk();
    ($this->admin)()->postJson("/api/v1/receptions/{$this->r->reception->id}/exceptions/{$returned->id}/resolve", ['outcome' => 'returned_to_supplier'])->assertOk();

    ($this->admin)()->postJson($this->url, ($this->payload)(['barcode' => 'NEW-2', 'receptionExceptionId' => $returned->id]))
        ->assertUnprocessable()->assertJsonValidationErrors('receptionExceptionId');
    ($this->admin)()->postJson($this->url, ($this->payload)(['receptionExceptionId' => $todo->id]))->assertCreated();

    expect(ExceptionalCreation::sole()->reception_exception_id)->toBe($todo->id)
        ->and(AuditLog::where('action', 'reception_exception.resolved')->count())->toBe(2);
});

it('ne crée rien et laisse le signalement ouvert si le code diffère ou si la création échoue', function (): void {
    $exception = ($this->report)('NEW-1');
    $cancelled = Order::factory()->withStatus(OrderStatus::CANCELLED)->create(['organization_id' => $this->r->organizationId, 'customer_id' => $this->order->customer_id]);

    ($this->admin)()->postJson($this->url, ($this->payload)(['barcode' => 'NEW-2', 'receptionExceptionId' => $exception->id]))
        ->assertUnprocessable()->assertJsonValidationErrors('barcode');
    ($this->admin)()->postJson($this->url, ($this->payload)(['orderId' => $cancelled->id, 'receptionExceptionId' => $exception->id]))
        ->assertUnprocessable()->assertJsonValidationErrors('orderId');

    expect($exception->fresh()->status)->toBe('open')->and(Package::whereIn('barcode', ['NEW-1', 'NEW-2'])->count())->toBe(0)
        ->and(ExceptionalCreation::count())->toBe(0);
});

it('exige aussi le droit de traiter les signalements pour en résoudre un', function (): void {
    ($this->grant)('packages.create_exceptional');
    $exception = ($this->report)('NEW-1');

    ($this->agent)()->postJson($this->url, ($this->payload)(['receptionExceptionId' => $exception->id]))->assertForbidden();

    expect($exception->fresh()->status)->toBe('open');
});

it('un scan de constat d’un code inconnu ne crée jamais ni colis, ni lien, ni réception', function (): void {
    $before = [Package::count(), ReceptionPackage::count(), Reception::count()];

    ($this->agent)()->postJson("/api/v1/receptions/{$this->r->reception->id}/packages/check", ['packageBarcode' => 'NEW-1', 'presence' => 'received', 'condition' => 'intact'])
        ->assertUnprocessable();

    expect([Package::count(), ReceptionPackage::count(), Reception::count()])->toBe($before)->and(ExceptionalCreation::count())->toBe(0);
});
