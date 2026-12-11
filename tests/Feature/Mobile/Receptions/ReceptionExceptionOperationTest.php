<?php

use App\Modules\Agencies\Models\Depot;
use App\Modules\Audit\Models\AuditLog;
use App\Modules\Customers\Models\Customer;
use App\Modules\Documents\Models\Document;
use App\Modules\Packages\Models\Package;
use App\Modules\Receptions\Actions\ResolveReceptionException;
use App\Modules\Receptions\Models\Reception;
use App\Modules\Receptions\Models\ReceptionException;
use App\Modules\Receptions\Models\ReceptionPackage;
use App\Shared\Support\AuditContext;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\Support\MobileUsers;
use Tests\Support\Receptions;

/**
 * Colis inconnu signalé au dépôt (écart 2) : `reception.exception.report` n'écrit
 * qu'une exception — jamais de colis, de lien ni de réception —, idempotente par
 * réception et code tant qu'elle est ouverte, auditée ; servie à l'appareil tant
 * qu'elle est ouverte.
 */
beforeEach(function (): void {
    Storage::fake('local');
    $this->seed();
    $this->org = authOrganization();
    [, $this->depot] = MobileUsers::depotAgent($this->org);
    $customer = Customer::factory()->create(['organization_id' => $this->org->id, 'code' => 'ikea']);
    $this->reception = Receptions::reception($customer, $this->depot, '45879', ['B-1', 'B-2']);
    $this->headers = MobileUsers::headers($this, 'agent@depot.test');
    $this->report = fn (array $payload, ?Reception $reception = null): array => [
        'operationId' => (string) Str::uuid(), 'type' => 'reception.exception.report', 'dependsOn' => [],
        'target' => ['type' => 'reception', 'id' => ($reception ?? $this->reception)->id],
        'payload' => ['receptionId' => ($reception ?? $this->reception)->id, ...$payload],
    ];
    $this->push = fn (array $operations): array => $this->withHeaders($this->headers)
        ->postJson('/api/v1/mobile/sync/operations', ['protocol' => 1, 'operations' => $operations])->assertOk()->json('results');
    $this->counts = fn (): array => [Package::count(), ReceptionPackage::count(), Reception::count()];
});

it('enregistre le code inconnu, sans rien créer d’autre, et l’audite', function (): void {
    $before = ($this->counts)();

    [$result] = ($this->push)([($this->report)(['code' => ' X-404 ', 'comment' => 'Carton sans étiquette client'])]);

    $exception = ReceptionException::sole();
    expect($result['result'])->toBe('accepted')
        ->and($result['data'])->toMatchArray(['id' => $exception->id, 'receptionId' => $this->reception->id, 'code' => 'X-404', 'status' => 'open', 'hasPhoto' => false])
        ->and($exception->reported_by)->not->toBeNull()
        ->and(($this->counts)())->toBe($before)
        ->and(AuditLog::where('action', 'reception_exception.reported')->sole()->new_values)->toMatchArray(['code' => 'X-404', 'comment' => 'Carton sans étiquette client']);
});

it('est idempotent par réception et code tant que l’exception est ouverte', function (): void {
    [$first] = ($this->push)([($this->report)(['code' => 'X-404'])]);
    [$second] = ($this->push)([($this->report)(['code' => 'X-404', 'comment' => 'Encore lui'])]);

    expect($second['result'])->toBe('accepted')->and($second['data']['id'])->toBe($first['data']['id'])
        ->and(ReceptionException::count())->toBe(1)->and(ReceptionException::sole()->comment)->toBeNull()
        ->and(AuditLog::where('action', 'reception_exception.reported')->count())->toBe(1);

    app(ResolveReceptionException::class)->execute(ReceptionException::sole(), 'returned_to_supplier', null, new AuditContext($this->org->id, authUser()));
    [$again] = ($this->push)([($this->report)(['code' => 'X-404'])]);

    expect($again['data']['id'])->not->toBe($first['data']['id'])->and(ReceptionException::count())->toBe(2);
});

it('refuse un code de la réception, une réception hors périmètre ou clôturée', function (): void {
    $elsewhere = Receptions::reception(Customer::factory()->create(['organization_id' => $this->org->id]), Depot::factory()->forAgency($this->depot->agency)->create(), '1', ['Z-1']);
    $closed = Receptions::reception(Customer::factory()->create(['organization_id' => $this->org->id]), $this->depot, '2', ['C-1']);
    $closed->update(['status' => 'closed']);

    $results = ($this->push)([
        ($this->report)(['code' => 'B-1']),
        ($this->report)(['code' => 'X-1'], $elsewhere),
        ($this->report)(['code' => 'X-1'], $closed),
        ($this->report)(['code' => '']),
    ]);

    expect(collect($results)->pluck('code')->all())->toBe(['invalid', 'not_found', 'invalid', 'invalid'])
        ->and(ReceptionException::count())->toBe(0);
});

it('rattache la photo envoyée avant à l’exception', function (): void {
    $file = UploadedFile::fake()->image('inconnu.jpg', 64, 64);
    $sha = hash_file('sha256', $file->getRealPath());
    $this->withHeaders($this->headers + ['Accept' => 'application/json'])
        ->post('/api/v1/mobile/sync/media', ['file' => $file, 'sha256' => $sha, 'operationId' => (string) Str::uuid()])->assertCreated();
    app('auth')->forgetGuards();

    [$result] = ($this->push)([($this->report)(['code' => 'X-404', 'photoSha256' => $sha])]);

    $document = Document::sole();
    expect($result['data']['hasPhoto'])->toBeTrue()
        ->and($document->document_type)->toBe('reception_exception_photo')
        ->and(ReceptionException::sole()->photo_document_id)->toBe($document->id);
});

it('sert au dépôt ses exceptions ouvertes, et les retire une fois traitées', function (): void {
    ($this->push)([($this->report)(['code' => 'X-404'])]);
    $scope = ['scope' => "depot:{$this->depot->id}"];

    $first = $this->withHeaders($this->headers)->getJson('/api/v1/mobile/sync/bootstrap?'.http_build_query($scope))->assertOk();
    expect(collect($first->json('entities.receptionExceptions'))->pluck('code')->all())->toBe(['X-404'])
        ->and($first->json('entities.receptionPackages.0.order'))->toHaveKeys(['id', 'number']);

    app(ResolveReceptionException::class)->execute(ReceptionException::sole(), 'other_reception', 'Réception 45880', new AuditContext($this->org->id, authUser()));
    $changes = $this->withHeaders($this->headers)->getJson('/api/v1/mobile/sync/changes?'.http_build_query([...$scope, 'since' => $first->json('cursor')]))->assertOk();

    expect($changes->json('upserts.receptionExceptions'))->toBe([]);
});
