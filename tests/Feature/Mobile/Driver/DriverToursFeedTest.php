<?php

use App\Modules\Customers\Models\Customer;
use App\Modules\Drivers\Models\Driver;
use App\Modules\Packages\Models\Package;
use App\Modules\Tours\Enums\TourStatus;
use Illuminate\Support\Carbon;
use Tests\Support\MobileTours;
use Tests\Support\MobileUsers;
use Tests\Support\Receptions;

/**
 * Le chauffeur télécharge ses seules tournées (il en est le chauffeur
 * affecté, relu à chaque requête), avec les colis de leurs services actifs.
 */
beforeEach(function (): void {
    $this->seed();
    $org = authOrganization();
    [, $this->driver] = MobileUsers::driver($org);
    [, $depot] = MobileUsers::depotAgent($org);
    $customer = Customer::factory()->create(['organization_id' => $org->id, 'code' => 'ikea']);
    Receptions::reception($customer, $depot, '45879', ['B-1', 'B-2']);
    $order = Package::where('barcode', 'B-1')->sole()->order;
    $other = Driver::factory()->forOrganization($org)->create();

    $this->mine = MobileTours::tour($depot, 'T-MOI', ['driver_id' => $this->driver->id]);
    MobileTours::plan($this->mine, $order, [Package::where('barcode', 'B-1')->sole()]);
    $this->theirs = MobileTours::tour($depot, 'T-AUTRE', ['driver_id' => $other->id]);
    MobileTours::plan($this->theirs, $order, [Package::where('barcode', 'B-2')->sole()]);
    MobileTours::tour($depot, 'T-FINIE', ['driver_id' => $this->driver->id, 'status' => TourStatus::COMPLETED]);

    $this->get = fn (string $url) => $this->withHeaders(MobileUsers::headers($this, 'chauffeur@depot.test'))->getJson('/api/v1/mobile/'.$url);
});

it('télécharge les seules tournées actives du chauffeur, avec leurs colis', function (): void {
    $data = ($this->get)('sync/bootstrap?scope=driver')->assertOk()->json();

    expect(collect($data['entities']['tours'])->pluck('number')->all())->toBe(['T-MOI'])
        ->and(collect($data['entities']['tourPackages'])->pluck('package.barcode')->all())->toBe(['B-1'])
        ->and($data['complete'])->toBeTrue()
        ->and($data['referentials']['settings']['loading'])->toBe(['ready' => 'prepared', 'loaded' => 'loaded']);
});

it('retire une tournée réaffectée à un autre chauffeur au changement suivant', function (): void {
    $cursor = ($this->get)('sync/bootstrap?scope=driver')->json('cursor');
    Carbon::setTestNow(now()->addMinutes(5));
    $this->mine->update(['driver_id' => $this->theirs->driver_id]);

    $changes = ($this->get)('sync/changes?scope=driver&since='.urlencode($cursor))->assertOk()->json();

    expect($changes['upserts']['tours'])->toBe([])->and($changes['upserts']['tourPackages'])->toBe([]);
});
