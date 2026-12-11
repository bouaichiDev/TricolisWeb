<?php

use App\Modules\Customers\Models\Customer;
use App\Modules\Documents\Models\Document;
use App\Modules\Identity\Models\Permission;
use App\Modules\Identity\Models\Role;
use App\Modules\Identity\Models\RolePermission;
use App\Modules\Identity\Models\User;
use App\Modules\Receptions\Models\ReceptionPackage;
use Database\Seeders\RoleSeeder;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\Support\MobileUsers;
use Tests\Support\Receptions;

/**
 * Clôture et photo depuis l'application : la clôture exige son droit et la
 * version vue de la réception ; la photo rattache un média déjà envoyé par le
 * même compte, une seule fois.
 */
beforeEach(function (): void {
    Storage::fake('local');
    $this->seed();
    $this->org = authOrganization();
    [, $depot] = MobileUsers::depotAgent($this->org);
    $customer = Customer::factory()->create(['organization_id' => $this->org->id, 'code' => 'ikea']);
    $this->reception = Receptions::reception($customer, $depot, '45879', ['B-1', 'B-2']);
    $this->headers = MobileUsers::headers($this, 'agent@depot.test');
    $this->op = fn (string $type, array $payload, ?int $version = null, array $dependsOn = []): array => [
        'operationId' => (string) Str::uuid(), 'type' => $type, 'dependsOn' => $dependsOn, 'entityVersion' => $version,
        'target' => ['type' => 'reception', 'id' => $this->reception->id], 'occurredAtDevice' => '2026-10-31T08:00:00+01:00',
        'payload' => ['receptionId' => $this->reception->id, ...$payload],
    ];
    $this->push = fn (array $operations, ?array $headers = null): array => $this->withHeaders($headers ?? $this->headers)
        ->postJson('/api/v1/mobile/sync/operations', ['protocol' => 1, 'operations' => $operations])->assertOk()->json('results');
    $this->grantClose = function (string ...$codes): void {
        $role = Role::where('organization_id', $this->org->id)->where('code', RoleSeeder::DEPOT_AGENT_CODE)->sole();
        foreach (['receptions.close', ...$codes] as $code) {
            RolePermission::firstOrCreate(['role_id' => $role->id, 'permission_id' => Permission::where('code', $code)->value('id')]);
        }
    };
    $this->media = function (string $email = 'agent@depot.test'): string {
        $file = UploadedFile::fake()->image('constat.jpg', 64, 64);
        $sha = hash_file('sha256', $file->getRealPath());
        $this->withHeaders(MobileUsers::headers($this, $email) + ['Accept' => 'application/json'])
            ->post('/api/v1/mobile/sync/media', ['file' => $file, 'sha256' => $sha, 'operationId' => (string) Str::uuid()])->assertCreated();
        // Le client de test garde l'utilisateur résolu d'une requête à l'autre ; une vraie requête repart de zéro.
        app('auth')->forgetGuards();

        return $sha;
    };
    $this->linkId = fn (string $barcode): string => ReceptionPackage::whereHas('package', fn ($q) => $q->where('barcode', $barcode))->value('id');
});

it('refuse la clôture à qui n’en a pas le droit', function (): void {
    expect(($this->push)([($this->op)('reception.close', ['partial' => true], 1)])[0])->toMatchArray(['result' => 'rejected', 'code' => 'forbidden']);
});

it('clôture partiellement sur demande explicite, jamais par défaut', function (): void {
    ($this->grantClose)('receptions.close_partial');
    $signature = ($this->media)();

    [$full] = ($this->push)([($this->op)('reception.close', ['partial' => false], 1)]);
    [$partial] = ($this->push)([($this->op)('reception.close', ['partial' => true, 'reason' => 'Camion incomplet', 'signatureSha256' => $signature], 1)]);

    expect($full)->toMatchArray(['result' => 'rejected', 'code' => 'invalid'])
        ->and($partial['result'])->toBe('accepted')
        ->and($partial['data'])->toMatchArray(['id' => $this->reception->id, 'status' => 'partial'])
        ->and($this->reception->fresh()->status)->toBe('partial');
});

it('met en conflit une clôture décidée sur une réception qui a changé', function (): void {
    ($this->grantClose)();
    ($this->push)([($this->op)('reception.package.check', ['packageBarcode' => 'B-1', 'presence' => 'received', 'condition' => 'intact'])]);

    [$late] = ($this->push)([($this->op)('reception.close', ['partial' => true, 'reason' => 'Camion incomplet'], 1)]);

    expect($late)->toMatchArray(['result' => 'conflict'])
        ->and($late['current'])->toMatchArray(['status' => 'in_progress'])
        ->and($this->reception->fresh()->status)->toBe('in_progress');
});

it('rattache la photo envoyée au colis, une seule fois', function (): void {
    $sha = ($this->media)();
    $photo = ($this->op)('reception.package.photo', ['receptionPackageId' => ($this->linkId)('B-1'), 'mediaSha256' => $sha]);

    [$first] = ($this->push)([$photo]);
    ($this->push)([[...$photo, 'operationId' => (string) Str::uuid()]]);

    $document = Document::sole();
    expect($first['result'])->toBe('accepted')
        ->and($document->document_type)->toBe('reception_photo')
        ->and($document->links()->where('entity_type', 'reception_package')->where('entity_id', ($this->linkId)('B-1'))->count())->toBe(1);
});

it('refuse un média inconnu ou envoyé par un autre compte', function (): void {
    MobileUsers::depotAgent($this->org, 'autre@depot.test');
    $foreign = ($this->media)('autre@depot.test');

    $results = ($this->push)([
        ($this->op)('reception.package.photo', ['receptionPackageId' => ($this->linkId)('B-1'), 'mediaSha256' => str_repeat('a', 64)]),
        ($this->op)('reception.package.photo', ['receptionPackageId' => ($this->linkId)('B-1'), 'mediaSha256' => $foreign]),
    ]);

    expect(collect($results)->pluck('code')->all())->toBe(['invalid', 'invalid'])
        ->and(Document::sole()->links()->count())->toBe(0);
});

it('ne rattache ni ne retype un autre document du même compte portant cette empreinte', function (): void {
    $sha = str_repeat('b', 64);
    $invoice = Document::factory()->create([
        'organization_id' => $this->org->id, 'reference_number' => $sha, 'document_type' => 'invoice',
        'created_by' => User::where('email', 'agent@depot.test')->value('id'),
    ]);

    [$result] = ($this->push)([($this->op)('reception.package.photo', ['receptionPackageId' => ($this->linkId)('B-1'), 'mediaSha256' => $sha])]);

    expect($result['code'])->toBe('invalid')
        ->and($invoice->fresh()->document_type)->toBe('invoice')
        ->and($invoice->links()->count())->toBe(0);
});

it('ne rattache pas une photo dont le constat a été rejeté', function (): void {
    $sha = ($this->media)();
    $check = ($this->op)('reception.package.check', ['packageBarcode' => 'INCONNU', 'presence' => 'received']);
    $photo = ($this->op)('reception.package.photo', ['receptionPackageId' => ($this->linkId)('B-1'), 'mediaSha256' => $sha], null, [$check['operationId']]);

    expect(collect(($this->push)([$check, $photo]))->pluck('code')->all())->toBe(['invalid', 'dependency_failed']);
});
