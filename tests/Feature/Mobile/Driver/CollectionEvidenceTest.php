<?php

use App\Modules\Collections\Models\CollectionDeclaration;
use App\Modules\Organizations\Models\Organization;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Str;
use Tests\Support\Collections;
use Tests\Support\MobileUsers;

/**
 * `tour.collection.declare` : justificatifs facultatifs (reçu, chèque) par le mécanisme des médias mobiles, moyens
 * restreints par l'organisation, et deux déclarations identiques sous deux opérations : gardées, signalées.
 */
beforeEach(function (): void {
    $this->seed();
    $this->s = Collections::scenario();
    $this->headers = MobileUsers::headers($this, 'chauffeur@depot.test');
    $this->push = fn (array $operations): array => $this->withHeaders($this->headers)
        ->postJson('/api/v1/mobile/sync/operations', ['protocol' => 1, 'operations' => $operations])->assertOk()->json('results');
    $this->photo = function (): string {
        $file = UploadedFile::fake()->image('recu.jpg', 30, 30);
        $sha = hash_file('sha256', $file->getRealPath());
        $this->withHeaders($this->headers + ['Accept' => 'application/json'])->post('/api/v1/mobile/sync/media', ['file' => $file, 'sha256' => $sha, 'operationId' => (string) Str::uuid()])->assertCreated();
        app('auth')->forgetGuards();

        return $sha;
    };
    $this->backOffice = fn () => $this->actingAs(authUser(), 'sanctum')->withHeaders(['X-Organization-Id' => $this->s->org->id]);
});

it('rattache la photo du reçu à la déclaration, servie et téléchargeable au back-office', function (): void {
    $sha = ($this->photo)();
    [$result] = ($this->push)([Collections::declare($this->s, ['method' => 'cheque', 'reference' => 'CHQ-1', 'photoSha256s' => [$sha]])]);
    $declaration = CollectionDeclaration::sole();
    $document = $declaration->documents()->sole();

    expect($result['result'])->toBe('accepted')->and($document->document_type)->toBe('collection_evidence')->and($document->reference_number)->toBe($sha);
    $json = ($this->backOffice)()->getJson("/api/v1/collection-declarations/{$declaration->id}")->assertOk()->json('data');
    expect($json['documents'][0])->toMatchArray(['id' => $document->id, 'documentType' => 'collection_evidence', 'url' => "/api/v1/collection-declarations/{$declaration->id}/documents/{$document->id}"])
        ->and($json['methodLabel'])->toBe('Chèque');
    ($this->backOffice)()->get($json['documents'][0]['url'])->assertOk();
    ($this->backOffice)()->get("/api/v1/collection-declarations/{$declaration->id}/documents/".Str::ulid())->assertNotFound();
});

it('reste valable sans justificatif, et refuse d’un bloc une photo absente du serveur', function (): void {
    [$without] = ($this->push)([Collections::declare($this->s)]);
    [$missing] = ($this->push)([Collections::declare($this->s, ['amount' => 10, 'photoSha256s' => [str_repeat('d', 64)]])]);

    expect($without['result'])->toBe('accepted')->and($missing['result'])->toBe('rejected')->and($missing['code'])->toBe('invalid')
        ->and(CollectionDeclaration::count())->toBe(1)->and(CollectionDeclaration::sole()->documents()->count())->toBe(0);
});

it('ne propose et n’accepte que les moyens que garde l’organisation', function (): void {
    Organization::whereKey($this->s->org->id)->update(['settings' => json_encode(['collections' => ['methods' => ['cash', 'inconnu']]])]);
    [$refused] = ($this->push)([Collections::declare($this->s, ['method' => 'cheque'])]);
    [$kept] = ($this->push)([Collections::declare($this->s, ['method' => 'cash'])]);
    $page = $this->withHeaders($this->headers)->getJson('/api/v1/mobile/sync/bootstrap?scope=driver')->assertOk()->json();

    expect($refused['code'])->toBe('invalid')->and($refused['errors'])->toHaveKey('method')->and($kept['result'])->toBe('accepted')
        ->and($page['referentials']['settings']['collection']['methods'])->toBe([['code' => 'cash', 'label' => 'Espèces']])
        ->and(($this->backOffice)()->getJson('/api/v1/collections/settings')->assertOk()->json('data.methods'))->toBe([['code' => 'cash', 'label' => 'Espèces']]);
});

it('garde deux déclarations identiques d’opérations distinctes, signalées « doublon possible » ; le rejeu, lui, ne double rien', function (): void {
    $operation = Collections::declare($this->s, ['amount' => 20, 'reference' => 'TPE-7']);
    ($this->push)([$operation]);
    ($this->push)([$operation]);
    ($this->push)([Collections::declare($this->s, ['amount' => 20, 'reference' => 'TPE-7'])]);
    $this->travel(11)->minutes();
    ($this->push)([Collections::declare($this->s, ['amount' => 20, 'reference' => 'TPE-7'])]);

    $declarations = collect(($this->backOffice)()->getJson("/api/v1/collections/{$this->s->collection->id}")->assertOk()->json('data.declarations'));
    expect($declarations)->toHaveCount(3)->and($declarations->pluck('possibleDuplicate')->all())->toBe([true, true, false])
        ->and(($this->backOffice)()->getJson("/api/v1/collections/{$this->s->collection->id}")->json('data.flags.possibleDuplicate'))->toBeTrue();
});
