<?php

use App\Modules\Agencies\Models\Depot;
use App\Modules\Customers\Models\Customer;
use App\Modules\Documents\Models\Document;
use App\Modules\Identity\Models\Permission;
use App\Modules\Identity\Models\Role;
use App\Modules\Identity\Models\RolePermission;
use App\Modules\Packages\Models\Package;
use App\Modules\Receptions\Models\ReceptionPackage;
use Database\Seeders\RoleSeeder;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\Support\MobileUsers;
use Tests\Support\Receptions;

/**
 * Photos multiples d'un constat et consultation (écart 6) : chaque photo est une
 * opération, la même rattachée deux fois ne compte qu'une fois ; la liste des photos
 * d'un colis du dépôt se lit en ligne, chaque image par une adresse autorisée.
 */
beforeEach(function (): void {
    Storage::fake('local');
    $this->seed();
    $this->org = authOrganization();
    [, $this->depot] = MobileUsers::depotAgent($this->org);
    $customer = Customer::factory()->create(['organization_id' => $this->org->id, 'code' => 'ikea']);
    $this->reception = Receptions::reception($customer, $this->depot, '45879', ['B-1']);
    $this->otherDepot = Depot::factory()->forAgency($this->depot->agency)->create();
    Receptions::reception($customer, $this->otherDepot, '99999', ['F-1']);
    ReceptionPackage::query()->update(['presence' => 'received', 'condition' => 'damaged', 'comment' => 'Coin', 'status' => 'checked']);
    $this->b1 = Package::where('barcode', 'B-1')->sole();
    $this->link = ReceptionPackage::where('package_id', $this->b1->id)->sole();
    $this->headers = MobileUsers::headers($this, 'agent@depot.test');
    $this->media = function (string $name, int $width = 64): string {
        $file = UploadedFile::fake()->image($name, $width, 64);
        $sha = hash_file('sha256', $file->getRealPath());
        $this->withHeaders($this->headers + ['Accept' => 'application/json'])
            ->post('/api/v1/mobile/sync/media', ['file' => $file, 'sha256' => $sha, 'operationId' => (string) Str::uuid()])->assertCreated();
        app('auth')->forgetGuards();

        return $sha;
    };
    $this->photo = fn (string $sha): array => [
        'operationId' => (string) Str::uuid(), 'type' => 'reception.package.photo', 'dependsOn' => [],
        'target' => ['type' => 'reception', 'id' => $this->reception->id],
        'payload' => ['receptionId' => $this->reception->id, 'receptionPackageId' => $this->link->id, 'mediaSha256' => $sha],
    ];
    $this->push = fn (array $operations): array => $this->withHeaders($this->headers)
        ->postJson('/api/v1/mobile/sync/operations', ['protocol' => 1, 'operations' => $operations])->assertOk()->json('results');
    $this->list = fn (Package $package, ?string $depotId = null) => $this->withHeaders($this->headers)
        ->getJson("/api/v1/mobile/packages/{$package->id}/photos?depotId=".($depotId ?? $this->depot->id));
});

it('rattache plusieurs photos au même constat, sans doublon', function (): void {
    [$a, $b] = [($this->media)('a.jpg'), ($this->media)('b.jpg', 80)];

    $results = ($this->push)([($this->photo)($a), ($this->photo)($b), ($this->photo)($a)]);

    expect(collect($results)->pluck('result')->all())->toBe(['accepted', 'accepted', 'accepted'])
        ->and(Document::where('document_type', 'reception_photo')->count())->toBe(2)
        ->and(Document::whereHas('links', fn ($q) => $q->where('entity_type', 'reception_package')->where('entity_id', $this->link->id))->count())->toBe(2);
});

it('liste les photos du colis avec des adresses autorisées, et sert chaque image', function (): void {
    ($this->push)([($this->photo)(($this->media)('a.jpg')), ($this->photo)(($this->media)('b.jpg', 80))]);
    ($this->media)('jamais-rattachee.jpg', 96);

    $photos = ($this->list)($this->b1)->assertOk()->json('data');

    expect($photos)->toHaveCount(2)
        ->and(collect($photos)->pluck('type')->unique()->all())->toBe(['reception_photo'])
        ->and($photos[0]['url'])->toStartWith("/api/v1/mobile/packages/{$this->b1->id}/photos/")->toContain("depotId={$this->depot->id}");

    $image = $this->withHeaders($this->headers)->get($photos[0]['url'])->assertOk();
    expect($image->headers->get('Content-Type'))->toStartWith('image/');
    app('auth')->forgetGuards();
    $this->flushHeaders()->getJson($photos[0]['url'])->assertUnauthorized();
});

it('ne sert ni un colis hors du dépôt servi, ni une photo d’un autre colis, ni sans droit de voir', function (): void {
    ($this->push)([($this->photo)(($this->media)('a.jpg'))]);
    $document = Document::where('document_type', 'reception_photo')->sole();
    $foreign = Package::where('barcode', 'F-1')->sole();

    ($this->list)($foreign)->assertNotFound();
    ($this->list)($this->b1, $this->otherDepot->id)->assertNotFound();
    $this->withHeaders($this->headers)->get("/api/v1/mobile/packages/{$foreign->id}/photos/{$document->id}?depotId={$this->depot->id}")->assertNotFound();

    $role = Role::where('organization_id', $this->org->id)->where('code', RoleSeeder::DEPOT_AGENT_CODE)->sole();
    RolePermission::where('role_id', $role->id)->where('permission_id', Permission::where('code', 'receptions.view')->value('id'))->delete();
    app('auth')->forgetGuards();
    ($this->list)($this->b1)->assertForbidden();
});
