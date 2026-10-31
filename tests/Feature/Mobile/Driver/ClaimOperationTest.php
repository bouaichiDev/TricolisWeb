<?php

use App\Modules\Claims\Models\Claim;
use App\Modules\Documents\Models\DocumentLink;
use App\Modules\Orders\Models\OrderLine;
use App\Modules\Packages\Models\Package;
use App\Modules\Packages\Models\PackageOrderLine;
use App\Modules\Statuses\Models\Status;
use App\Modules\Tours\Enums\TourStatus;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\Support\DriverLoading;
use Tests\Support\MobileUsers;

/**
 * `tour.claim.create` : une réclamation du chauffeur sur un service de sa
 * tournée, par le `Claim` existant ; ni doublon ni article étranger ; photos.
 */
beforeEach(function (): void {
    Storage::fake('local');
    $this->seed();
    Status::firstOrCreate(['source' => 'claim', 'code' => 'open'], ['status' => 1, 'label' => 'Ouverte', 'position' => 10, 'is_default' => true, 'active' => true]);
    $this->s = DriverLoading::scenario();
    $this->s->tour->update(['status' => TourStatus::IN_PROGRESS]);
    $b1 = Package::where('barcode', 'B-1')->sole();
    $this->wardrobe = OrderLine::factory()->create(['order_id' => $b1->order_id, 'name' => 'Armoire PAX', 'quantity' => 1]);
    PackageOrderLine::create(['package_id' => $b1->id, 'order_line_id' => $this->wardrobe->id, 'quantity' => 1]);
    $this->serviceId = ($this->s->line)('B-1')->order_service_id;
    $this->headers = MobileUsers::headers($this, 'chauffeur@depot.test');
    $this->claim = fn (array $payload = [], $tour = null): array => DriverLoading::operation('tour.claim.create', $tour ?? $this->s->tour, [
        'orderServiceId' => $this->serviceId, 'claimType' => 'damaged', 'description' => 'Porte rayée au déballage', 'orderLineId' => $this->wardrobe->id, ...$payload,
    ]);
    $this->push = fn (array $operations): array => $this->withHeaders($this->headers)
        ->postJson('/api/v1/mobile/sync/operations', ['protocol' => 1, 'operations' => $operations])->assertOk()->json('results');
});

it('déclare une réclamation liée à la commande, au service, à la tournée, à l’article, avec sa photo', function (): void {
    $file = UploadedFile::fake()->image('rayure.jpg', 30, 30);
    $sha = hash_file('sha256', $file->getRealPath());
    $this->withHeaders($this->headers + ['Accept' => 'application/json'])->post('/api/v1/mobile/sync/media', ['file' => $file, 'sha256' => $sha, 'operationId' => (string) Str::uuid()])->assertCreated();
    app('auth')->forgetGuards();

    [$result] = ($this->push)([($this->claim)(['photoSha256s' => [$sha]])]);
    $claim = Claim::sole();

    expect($result['result'])->toBe('accepted')->and($claim->only(['order_service_id', 'tour_id', 'claim_type', 'status']))
        ->toBe(['order_service_id' => $this->serviceId, 'tour_id' => $this->s->tour->id, 'claim_type' => 'damaged', 'status' => 'open'])
        ->and($claim->title)->toContain('Armoire PAX')
        ->and(DocumentLink::where('entity_type', 'claim')->where('entity_id', $claim->id)->count())->toBe(1);
});

it('ne double pas une réclamation déclarée deux fois à l’identique, même par deux opérations', function (): void {
    [$first] = ($this->push)([($this->claim)()]);
    [$second] = ($this->push)([($this->claim)()]);

    expect($second['data']['id'])->toBe($first['data']['id'])->and(Claim::count())->toBe(1);
});

it('garde deux réclamations distinctes sur le même article quand les descriptions diffèrent', function (): void {
    [$first] = ($this->push)([($this->claim)()]);
    [$second] = ($this->push)([($this->claim)(['description' => 'Charnière cassée aussi'])]);

    expect($second['data']['id'])->not->toBe($first['data']['id'])->and(Claim::pluck('description')->sort()->values()->all())
        ->toBe(['Charnière cassée aussi', 'Porte rayée au déballage']);
});

it('borne le titre à la colonne, même pour un article au nom démesuré', function (): void {
    // Le nom tient dans sa colonne, mais « type — nom » la dépasserait.
    $this->wardrobe->update(['name' => str_repeat('A', 250)]);

    [$result] = ($this->push)([($this->claim)()]);

    expect($result['result'])->toBe('accepted')->and(mb_strlen(Claim::sole()->title))->toBeLessThanOrEqual(255);
});

it('refuse un article étranger, un type non configuré, la tournée d’un autre chauffeur', function (): void {
    [$foreign] = ($this->push)([($this->claim)(['orderLineId' => OrderLine::factory()->create()->id])]);
    [$type] = ($this->push)([($this->claim)(['claimType' => 'invente'])]);
    [$theirs] = ($this->push)([($this->claim)([], $this->s->other)]);

    expect($foreign['code'])->toBe('invalid')->and($type['code'])->toBe('invalid')->and($theirs['code'])->toBe('not_found')
        ->and(Claim::count())->toBe(0);
});

it('refuse d’un bloc une réclamation dont la photo manque au serveur (l’appareil la retient jusqu’à l’envoi)', function (): void {
    [$result] = ($this->push)([($this->claim)(['photoSha256s' => [str_repeat('c', 64)]])]);

    expect($result['code'])->toBe('invalid')->and(Claim::count())->toBe(0);
});
