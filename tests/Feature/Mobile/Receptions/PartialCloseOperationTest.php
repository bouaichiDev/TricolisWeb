<?php

use App\Modules\Audit\Models\AuditLog;
use App\Modules\Customers\Models\Customer;
use App\Modules\Documents\Models\Document;
use App\Modules\Identity\Models\Permission;
use App\Modules\Identity\Models\Role;
use App\Modules\Identity\Models\RolePermission;
use App\Modules\Mobile\Actions\ProvisionMobileRoles;
use App\Modules\Receptions\Models\ReceptionPackage;
use Database\Seeders\RoleSeeder;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\Support\MobileUsers;
use Tests\Support\Receptions;

/**
 * Clôture exceptionnelle depuis l'application (écart 1) : droit distinct
 * `receptions.close_partial`, motif d'au moins trois caractères, signature de
 * l'agent rattachée à la réception ; audit du motif, du nombre et de la liste
 * des colis non constatés. La clôture complète ne change pas.
 */
beforeEach(function (): void {
    Storage::fake('local');
    $this->seed();
    $this->org = authOrganization();
    [, $depot] = MobileUsers::depotAgent($this->org);
    $customer = Customer::factory()->create(['organization_id' => $this->org->id, 'code' => 'ikea']);
    $this->reception = Receptions::reception($customer, $depot, '45879', ['B-1', 'B-2']);
    $this->grant = function (string ...$codes): void {
        $role = Role::where('organization_id', $this->org->id)->where('code', RoleSeeder::DEPOT_AGENT_CODE)->sole();
        foreach ($codes as $code) {
            RolePermission::firstOrCreate(['role_id' => $role->id, 'permission_id' => Permission::where('code', $code)->value('id')]);
        }
    };
    ($this->grant)('receptions.close');
    $this->headers = MobileUsers::headers($this, 'agent@depot.test');
    $this->close = fn (array $payload, ?int $version = 1): array => [
        'operationId' => (string) Str::uuid(), 'type' => 'reception.close', 'dependsOn' => [], 'entityVersion' => $version,
        'target' => ['type' => 'reception', 'id' => $this->reception->id], 'payload' => ['receptionId' => $this->reception->id, 'partial' => true, ...$payload],
    ];
    $this->push = fn (array $operations): array => $this->withHeaders($this->headers)
        ->postJson('/api/v1/mobile/sync/operations', ['protocol' => 1, 'operations' => $operations])->assertOk()->json('results');
    $this->signature = function (): string {
        $file = UploadedFile::fake()->image('signature.png', 64, 32);
        $sha = hash_file('sha256', $file->getRealPath());
        $this->withHeaders($this->headers + ['Accept' => 'application/json'])
            ->post('/api/v1/mobile/sync/media', ['file' => $file, 'sha256' => $sha, 'operationId' => (string) Str::uuid()])->assertCreated();
        app('auth')->forgetGuards();

        return $sha;
    };
});

it('semé : le droit distinct existe, l’administrateur l’a, l’agent de dépôt non', function (): void {
    $codes = fn (string $role) => Role::where('organization_id', $this->org->id)->where('code', $role)->sole()->permissions()->pluck('code')->all();

    expect(Permission::whereIn('code', ['receptions.close_partial', 'receptions.resolve_exceptions'])->count())->toBe(2)
        ->and($codes('admin'))->toContain('receptions.close', 'receptions.close_partial', 'receptions.resolve_exceptions')
        ->and($codes(ProvisionMobileRoles::DEPOT_AGENT_CODE))->not->toContain('receptions.close_partial');
});

it('refuse la clôture partielle à qui n’a que le droit de clôturer', function (): void {
    [$result] = ($this->push)([($this->close)(['reason' => 'Camion incomplet', 'signatureSha256' => ($this->signature)()])]);

    expect($result)->toMatchArray(['result' => 'rejected', 'code' => 'forbidden'])
        ->and($this->reception->fresh()->status)->toBe('expected')
        ->and(Document::sole()->links()->count())->toBe(0);
});

it('exige un motif d’au moins trois caractères et la signature', function (): void {
    ($this->grant)('receptions.close_partial');
    $sha = ($this->signature)();

    $results = ($this->push)([
        ($this->close)(['signatureSha256' => $sha]),
        ($this->close)(['reason' => ' ab ', 'signatureSha256' => $sha]),
        ($this->close)(['reason' => 'Camion incomplet']),
    ]);

    expect(collect($results)->pluck('code')->all())->toBe(['invalid', 'invalid', 'invalid'])
        ->and(collect($results)->map(fn (array $r) => array_keys($r['errors']))->all())->toBe([['reason'], ['reason'], ['signatureSha256']])
        ->and($this->reception->fresh()->status)->toBe('expected')
        ->and(Document::sole()->links()->count())->toBe(0);
});

it('clôture, rattache la signature à la réception et audite motif et colis non constatés', function (): void {
    ($this->grant)('receptions.close_partial');
    ReceptionPackage::where('reception_id', $this->reception->id)->whereHas('package', fn ($q) => $q->where('barcode', 'B-1'))
        ->update(['presence' => 'received', 'condition' => 'intact', 'status' => 'checked']);
    $sha = ($this->signature)();

    [$result] = ($this->push)([($this->close)(['reason' => 'Camion incomplet', 'signatureSha256' => $sha])]);

    $document = Document::sole();
    $audit = AuditLog::where('action', 'reception.closed')->sole()->new_values;
    expect($result['result'])->toBe('accepted')
        ->and($this->reception->fresh()->status)->toBe('partial')
        ->and($document->document_type)->toBe('reception_close_signature')
        ->and($document->links()->where('entity_type', 'reception')->where('entity_id', $this->reception->id)->count())->toBe(1)
        ->and($audit)->toMatchArray(['status' => 'partial', 'pending' => 1, 'reason' => 'Camion incomplet', 'signatureDocumentId' => $document->id])
        ->and(collect($audit['uncheckedPackages'])->pluck('barcode')->all())->toBe(['B-2'])
        ->and(AuditLog::where('action', 'reception.close_signature_linked')->count())->toBe(1);
});

it('laisse la clôture complète inchangée : ni motif, ni signature, ni droit distinct', function (): void {
    ReceptionPackage::where('reception_id', $this->reception->id)->update(['presence' => 'received', 'condition' => 'intact', 'status' => 'checked']);

    [$result] = ($this->push)([($this->close)(['partial' => false])]);

    expect($result['result'])->toBe('accepted')
        ->and($this->reception->fresh()->status)->toBe('closed')
        ->and(AuditLog::where('action', 'reception.closed')->sole()->new_values)->toBe(['status' => 'closed', 'pending' => 0]);
});
