<?php

use App\Modules\Agencies\Models\Agency;
use App\Modules\Agencies\Models\Depot;
use App\Modules\Customers\Models\Customer;
use App\Modules\Orders\Models\Order;
use App\Modules\Packages\Models\Package;
use App\Modules\Receptions\Enums\ReceptionCondition;
use App\Modules\Receptions\Enums\ReceptionPresence;
use App\Modules\Receptions\Models\Reception;
use App\Modules\Receptions\Models\ReceptionPackage;
use App\Modules\Statuses\Models\Status;
use App\Shared\Database\MorphMap;
use Database\Seeders\ReceptionStatusSeeder;
use Illuminate\Database\UniqueConstraintViolationException;

/**
 * Réceptions : unicité par client, libellé préfixé, lien colis, statuts semés.
 */
beforeEach(function (): void {
    $this->seed();
    $this->org = authOrganization();
    $this->depot = Depot::factory()->forAgency(Agency::factory()->create(['organization_id' => $this->org->id]))->create();
    $this->reception = fn (Customer $customer, string $number = '45879') => Reception::create([
        'organization_id' => $this->org->id, 'customer_id' => $customer->id, 'depot_id' => $this->depot->id,
        'external_number' => $number, 'status' => 'expected',
    ]);
});

it('distingue le même numéro chez deux clients et le refuse chez le même', function (): void {
    $ikea = Customer::factory()->create(['organization_id' => $this->org->id, 'code' => 'ikea']);
    $schmidt = Customer::factory()->create(['organization_id' => $this->org->id, 'code' => 'schmidt']);

    expect(($this->reception)($ikea)->displayNumber())->toBe('IKEA-45879')
        ->and(($this->reception)($schmidt)->displayNumber())->toBe('SCHMIDT-45879');

    expect(fn () => ($this->reception)($ikea))->toThrow(UniqueConstraintViolationException::class);
});

it('lie un colis existant, avec présence et état séparés, et suit sa suppression', function (): void {
    $customer = Customer::factory()->create(['organization_id' => $this->org->id]);
    $order = Order::factory()->create(['organization_id' => $this->org->id, 'customer_id' => $customer->id]);
    $package = Package::factory()->create(['order_id' => $order->id]);
    $link = ReceptionPackage::create(['reception_id' => ($this->reception)($customer)->id, 'package_id' => $package->id, 'status' => 'pending']);

    expect($link->fresh()->presence)->toBe(ReceptionPresence::EXPECTED)
        ->and($link->fresh()->condition)->toBe(ReceptionCondition::UNKNOWN)
        ->and($link->fresh()->version)->toBe(1);

    $package->delete();

    expect(ReceptionPackage::count())->toBe(0);
});

it('sème les statuts de réception et de constat, rejouables', function (): void {
    $count = Status::whereIn('source', [MorphMap::RECEPTION, MorphMap::RECEPTION_PACKAGE])->count();

    $this->seed(ReceptionStatusSeeder::class);

    expect(Status::where('source', MorphMap::RECEPTION)->pluck('code')->sort()->values()->all())->toBe(['closed', 'expected', 'in_progress', 'partial'])
        ->and(Status::where('source', MorphMap::RECEPTION_PACKAGE)->pluck('code')->sort()->values()->all())->toBe(['checked', 'pending'])
        ->and(Status::whereIn('source', [MorphMap::RECEPTION, MorphMap::RECEPTION_PACKAGE])->count())->toBe($count);
});
