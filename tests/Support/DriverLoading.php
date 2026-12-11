<?php

declare(strict_types=1);

namespace Tests\Support;

use App\Modules\Customers\Models\Customer;
use App\Modules\Drivers\Models\Driver;
use App\Modules\Orders\Models\OrderServicePackage;
use App\Modules\Packages\Models\Package;
use App\Modules\Tours\Models\Tour;
use Illuminate\Support\Str;

/**
 * Un chauffeur et sa tournée du jour T-MOI : B-1 prêt, B-2 encore à préparer ;
 * une tournée T-AUTRE d'un autre chauffeur portant F-1.
 */
final class DriverLoading
{
    public static function scenario(): object
    {
        $org = authOrganization();
        [, $driver] = MobileUsers::driver($org);
        [, $depot] = MobileUsers::depotAgent($org);
        $customer = Customer::factory()->create(['organization_id' => $org->id, 'code' => 'ikea']);
        Receptions::reception($customer, $depot, '45879', ['B-1', 'B-2', 'F-1']);
        $package = static fn (string $code): Package => Package::where('barcode', $code)->sole();

        $tour = MobileTours::tour($depot, 'T-MOI', ['driver_id' => $driver->id]);
        MobileTours::plan($tour, $package('B-1')->order, [$package('B-1'), $package('B-2')]);
        $other = MobileTours::tour($depot, 'T-AUTRE', ['driver_id' => Driver::factory()->forOrganization($org)->create()->id]);
        MobileTours::plan($other, $package('F-1')->order, [$package('F-1')], 1);
        OrderServicePackage::where('package_id', $package('B-1')->id)->update(['status' => 'prepared']);

        return (object) ['org' => $org, 'driver' => $driver, 'tour' => $tour, 'other' => $other, 'line' => static fn (string $code): OrderServicePackage => OrderServicePackage::where('package_id', $package($code)->id)->sole()];
    }

    /**
     * @param  array<string, mixed>  $payload
     * @return array<string, mixed>
     */
    public static function operation(string $type, Tour $tour, array $payload): array
    {
        return [
            'operationId' => (string) Str::uuid(), 'type' => $type, 'dependsOn' => [], 'entityVersion' => null,
            'target' => ['type' => 'tour', 'id' => $tour->id], 'occurredAtDevice' => '2026-10-31T07:42:00+01:00',
            'payload' => ['tourId' => $tour->id, ...$payload],
        ];
    }
}
