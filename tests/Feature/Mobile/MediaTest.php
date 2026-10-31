<?php

use App\Modules\Documents\Models\Document;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\Support\MobileUsers;

/**
 * Médias hors ligne (photos, signatures) : envoyés à part, dédoublonnés par
 * empreinte — un renvoi après coupure rend le même document.
 */
beforeEach(function (): void {
    Storage::fake('local');
    $this->seed();
    MobileUsers::depotAgent(authOrganization());
    $this->headers = MobileUsers::headers($this, 'agent@depot.test');
    $this->send = fn (UploadedFile $file, ?string $sha = null) => $this->withHeaders($this->headers + ['Accept' => 'application/json'])
        ->post('/api/v1/mobile/sync/media', ['file' => $file, 'sha256' => $sha ?? hash_file('sha256', $file->getRealPath()), 'operationId' => (string) Str::uuid()]);
});

it('stocke un média et rend le même document au renvoi', function (): void {
    $file = UploadedFile::fake()->image('photo.jpg', 64, 64);

    $first = ($this->send)($file)->assertCreated()->json('data.documentId');
    $again = ($this->send)($file)->assertOk()->json('data.documentId');

    expect($again)->toBe($first)
        ->and(Document::count())->toBe(1)
        ->and(Document::sole()->document_type)->toBe('mobile_upload');
});

it('donne à chaque compte son propre document pour un même fichier', function (): void {
    MobileUsers::depotAgent(authOrganization(), 'autre@depot.test');
    $file = UploadedFile::fake()->image('photo.jpg', 64, 64);
    $mine = ($this->send)($file)->assertCreated()->json('data.documentId');
    app('auth')->forgetGuards();

    $theirs = $this->withHeaders(MobileUsers::headers($this, 'autre@depot.test') + ['Accept' => 'application/json'])
        ->post('/api/v1/mobile/sync/media', ['file' => $file, 'sha256' => hash_file('sha256', $file->getRealPath()), 'operationId' => (string) Str::uuid()])
        ->assertCreated()->json('data.documentId');

    expect($theirs)->not->toBe($mine)->and(Document::count())->toBe(2);
});

it('refuse une empreinte fausse et un SVG', function (string $case): void {
    $response = $case === 'empreinte'
        ? ($this->send)(UploadedFile::fake()->image('photo.jpg', 64, 64), str_repeat('a', 64))
        : ($this->send)(UploadedFile::fake()->createWithContent('x.svg', '<svg xmlns="http://www.w3.org/2000/svg"/>'));

    $response->assertUnprocessable();
    expect(Document::count())->toBe(0);
})->with(['empreinte', 'svg']);
