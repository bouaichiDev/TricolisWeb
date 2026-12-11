<?php

use App\Modules\Customers\Models\Customer;
use App\Modules\Documents\Models\Document;
use App\Modules\Orders\Models\OrderServicePackage;
use App\Modules\Packages\Models\Package;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\Support\MobileTours;
use Tests\Support\MobileUsers;
use Tests\Support\Receptions;

/**
 * `tour.package.photo` : la photo d'une anomalie de préparation, rattachée à
 * la ligne préparée, depuis les seuls médias mobiles de son auteur.
 */
beforeEach(function (): void {
    Storage::fake('local');
    $this->seed();
    $org = authOrganization();
    [, $depot] = MobileUsers::depotAgent($org);
    $customer = Customer::factory()->create(['organization_id' => $org->id, 'code' => 'ikea']);
    Receptions::reception($customer, $depot, '45879', ['B-1']);
    $package = Package::where('barcode', 'B-1')->sole();
    $this->tour = MobileTours::tour($depot, 'T-JOUR');
    MobileTours::plan($this->tour, $package->order, [$package]);
    $this->line = OrderServicePackage::sole();
    $this->headers = MobileUsers::headers($this, 'agent@depot.test');

    $this->photo = fn (string $sha) => $this->withHeaders($this->headers)->postJson('/api/v1/mobile/sync/operations', ['protocol' => 1, 'operations' => [[
        'operationId' => (string) Str::uuid(), 'type' => 'tour.package.photo', 'dependsOn' => [], 'entityVersion' => null,
        'target' => ['type' => 'tour', 'id' => $this->tour->id], 'occurredAtDevice' => '2026-10-31T08:00:00+01:00',
        'payload' => ['tourId' => $this->tour->id, 'servicePackageId' => $this->line->id, 'mediaSha256' => $sha],
    ]]])->assertOk()->json('results.0');
});

it('rattache à la ligne préparée la photo envoyée par l’agent', function (): void {
    $file = UploadedFile::fake()->image('anomalie.jpg', 64, 64);
    $sha = hash_file('sha256', $file->getRealPath());
    $this->withHeaders($this->headers + ['Accept' => 'application/json'])
        ->post('/api/v1/mobile/sync/media', ['file' => $file, 'sha256' => $sha, 'operationId' => (string) Str::uuid()])->assertCreated();
    app('auth')->forgetGuards();

    $result = ($this->photo)($sha);

    expect($result['result'])->toBe('accepted')
        ->and(Document::sole()->document_type)->toBe('preparation_photo')
        ->and(Document::sole()->links()->where('entity_type', 'order_service_package')->where('entity_id', $this->line->id)->exists())->toBeTrue();
});

it('refuse une photo jamais envoyée', function (): void {
    expect(($this->photo)(str_repeat('a', 64))['code'])->toBe('invalid');
});
