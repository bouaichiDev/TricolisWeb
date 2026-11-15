<?php

use App\Modules\Identity\Models\User;
use App\Modules\Organizations\Models\Organization;
use App\Modules\Receptions\Models\Reception;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\Support\Receptions;

/**
 * API des réceptions : périmètre par dépôt, recherche par libellé préfixé,
 * compteurs, constat par scan, conflit 409, clôture réservée à l'encadrement.
 */
beforeEach(function (): void {
    Storage::fake('local');
    $this->seed();
    $this->r = Receptions::scenario();
    $this->as = fn ($user) => $this->actingAs($user)->withHeaders(['X-Organization-Id' => $this->r->organizationId]);
    $this->agent = fn () => ($this->as)($this->r->agent);
    $this->admin = fn () => ($this->as)(authUser());
    $this->url = "/api/v1/receptions/{$this->r->reception->id}";
});

it('ne liste à l’agent que les réceptions de ses dépôts, cherchables par libellé préfixé', function (): void {
    $ids = collect(($this->agent)()->getJson('/api/v1/receptions')->assertOk()->json('data'))->pluck('id');

    expect($ids->all())->toEqualCanonicalizing([$this->r->reception->id, $this->r->otherReception->id])
        ->and($ids)->not->toContain($this->r->foreignReception->id);

    $code = strtoupper($this->r->reception->customer->code);
    ($this->agent)()->getJson('/api/v1/receptions?search='.urlencode("{$code}-45879"))->assertOk()->assertJsonCount(1, 'data')
        ->assertJsonPath('data.0.displayNumber', "{$code}-45879");
    ($this->agent)()->getJson('/api/v1/receptions?search=45879')->assertOk()->assertJsonCount(2, 'data');
});

it('détaille la réception avec ses compteurs et ses colis', function (): void {
    ($this->agent)()->postJson("{$this->url}/packages/check", ['packageBarcode' => 'B-1', 'presence' => 'received', 'condition' => 'damaged', 'comment' => 'Coin écrasé'])
        ->assertOk()->assertJsonPath('data.presence', 'received')->assertJsonPath('data.version', 2);

    ($this->agent)()->getJson($this->url)->assertOk()
        ->assertJsonPath('data.counts', ['total' => 2, 'expected' => 1, 'received' => 1, 'missing' => 0, 'damaged' => 1, 'refused' => 0])
        ->assertJsonPath('data.status', 'in_progress');
    ($this->agent)()->getJson("{$this->url}/packages?presence=expected")->assertOk()->assertJsonCount(1, 'data')
        ->assertJsonPath('data.0.barcode', 'B-2');
});

it('répond 409 avec l’état serveur sur un constat périmé', function (): void {
    ($this->agent)()->postJson("{$this->url}/packages/check", ['packageBarcode' => 'B-1', 'presence' => 'received', 'condition' => 'intact', 'expectedVersion' => 1])->assertOk();

    ($this->agent)()->postJson("{$this->url}/packages/check", ['packageBarcode' => 'B-1', 'presence' => 'missing', 'expectedVersion' => 1])
        ->assertStatus(409)->assertJsonPath('code', 'conflict')->assertJsonPath('current.presence', 'received');
});

it('réserve la clôture à l’encadrement, et cache les autres organisations et dépôts', function (): void {
    ($this->agent)()->postJson("{$this->url}/close", ['partial' => true])->assertForbidden();
    ($this->admin)()->postJson("{$this->url}/close", ['partial' => true])->assertUnprocessable()->assertJsonValidationErrors('reason');
    ($this->admin)()->postJson("{$this->url}/close", ['partial' => true, 'reason' => 'Camion incomplet'])->assertOk()->assertJsonPath('data.status', 'partial');
    ($this->admin)()->postJson("{$this->url}/reopen", ['reason' => 'Correction'])->assertOk()->assertJsonPath('data.status', 'in_progress');

    ($this->agent)()->getJson("/api/v1/receptions/{$this->r->foreignReception->id}")->assertNotFound();
    $foreign = Reception::factory()->create(['organization_id' => Organization::factory()->create()->id]);
    ($this->admin)()->getJson("/api/v1/receptions/{$foreign->id}")->assertNotFound();
});

it('accepte une photo de constat, refuse un SVG, et refuse sans permission', function (): void {
    $linkId = ($this->agent)()->getJson("{$this->url}/packages")->json('data.0.id');

    ($this->agent)()->post("{$this->url}/packages/{$linkId}/photos", ['photo' => UploadedFile::fake()->image('p.jpg', 100, 100)], ['Accept' => 'application/json'])->assertCreated();
    ($this->agent)()->post("{$this->url}/packages/{$linkId}/photos", ['photo' => UploadedFile::fake()->createWithContent('p.svg', '<svg xmlns="http://www.w3.org/2000/svg"/>')], ['Accept' => 'application/json'])
        ->assertUnprocessable()->assertJsonValidationErrors('photo');

    ($this->as)(User::factory()->create())->getJson('/api/v1/receptions')->assertForbidden();
});

it('sert au back-office les causes de dommage du référentiel, à qui lit les réceptions', function (): void {
    ($this->agent)()->getJson('/api/v1/receptions/damage-causes')->assertOk()
        ->assertJsonFragment(['code' => 'crushed', 'label' => 'Écrasé', 'requiresComment' => false])
        ->assertJsonFragment(['code' => 'other', 'requiresComment' => true]);

    ($this->as)(User::factory()->create())->getJson('/api/v1/receptions/damage-causes')->assertForbidden();
});
