<?php

use App\Modules\Agencies\Models\Depot;
use App\Modules\Customers\Models\Customer;
use App\Modules\Receptions\Models\ReceptionPackage;
use Illuminate\Support\Carbon;
use Tests\Support\MobileUsers;
use Tests\Support\Receptions;

/**
 * Téléchargement initial et changements : référentiels servis par l'API,
 * entités du seul périmètre demandé, tombstones pour ce qui en sort.
 */
beforeEach(function (): void {
    $this->seed();
    $this->org = authOrganization();
    [$membership, $this->depot] = MobileUsers::depotAgent($this->org);
    $customer = Customer::factory()->create(['organization_id' => $this->org->id, 'code' => 'ikea']);
    $this->mine = Receptions::reception($customer, $this->depot, '45879', ['B-1', 'B-2']);
    $this->elsewhere = Receptions::reception($customer, Depot::factory()->forAgency($this->depot->agency)->create(), '99999', ['F-1']);
    $this->headers = MobileUsers::headers($this, 'agent@depot.test');
    $this->get = fn (string $url) => $this->withHeaders($this->headers)->getJson('/api/v1/mobile/'.$url);
});

it('télécharge les référentiels et les réceptions du seul dépôt servi', function (): void {
    $data = ($this->get)("sync/bootstrap?scope=depot:{$this->depot->id}")->assertOk()->json();

    expect($data['protocol'])->toBe(1)
        ->and(collect($data['referentials']['statuses'])->where('source', 'reception')->pluck('code')->sort()->values()->all())->toBe(['closed', 'expected', 'in_progress', 'partial'])
        ->and($data['referentials']['settings']['breaks'])->toBe(['afterMinutes' => 240, 'durationMinutes' => 45])
        ->and(collect($data['entities']['receptions'])->pluck('id')->all())->toBe([$this->mine->id])
        ->and(collect($data['entities']['receptionPackages'])->pluck('barcode')->sort()->values()->all())->toBe(['B-1', 'B-2'])
        ->and($data['entities']['receptions'][0]['displayNumber'])->toBe('IKEA-45879')
        ->and($data['cursor'])->toBeString()
        // Les pages des colis du dépôt suivent celles des réceptions.
        ->and($data['complete'])->toBeFalse()->and($data['next'])->toBe('packages:');
});

it('refuse un périmètre que l’utilisateur ne sert pas', function (string $scope): void {
    ($this->get)("sync/bootstrap?scope={$scope}")->assertForbidden();
})->with(['depot:01JZZZZZZZZZZZZZZZZZZZZZZZ', 'driver', 'tout']);

it('rend les changements du seul dépôt depuis un curseur, sans rien dire des autres dépôts', function (): void {
    $cursor = ($this->get)("sync/bootstrap?scope=depot:{$this->depot->id}")->json('cursor');
    Carbon::setTestNow(now()->addMinutes(5));

    ReceptionPackage::whereHas('package', fn ($q) => $q->where('barcode', 'B-1'))->first()->update(['presence' => 'received', 'condition' => 'intact', 'status' => 'checked']);
    $this->elsewhere->touch();

    $changes = ($this->get)("sync/changes?scope=depot:{$this->depot->id}&since=".urlencode($cursor))->assertOk()->json();

    expect(collect($changes['upserts']['receptionPackages'])->pluck('barcode'))->toContain('B-1')
        ->and(json_encode($changes))->not->toContain($this->elsewhere->id)
        ->and($changes['tombstones'])->toBe([])
        ->and($changes['referentials']['settings']['receptionWindowDays'])->toBe(7)
        ->and($changes['cursor'])->not->toBe($cursor);
});

it('refuse un curseur illisible', function (): void {
    ($this->get)("sync/changes?scope=depot:{$this->depot->id}&since=n-importe-quoi")->assertUnprocessable();
});
