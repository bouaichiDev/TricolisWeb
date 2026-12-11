<?php

declare(strict_types=1);

namespace Tests\Support;

use App\Modules\Agencies\Models\Agency;
use App\Modules\Agencies\Models\Depot;
use App\Modules\Customers\Models\Customer;
use App\Modules\Identity\Models\Role;
use App\Modules\Identity\Models\User;
use App\Modules\Orders\Models\Order;
use App\Modules\Organizations\Models\OrganizationUser;
use App\Modules\Packages\Models\Package;
use App\Modules\Receptions\Models\DepotUser;
use App\Modules\Receptions\Models\Reception;
use App\Modules\Receptions\Models\ReceptionPackage;
use Database\Seeders\RoleSeeder;

/**
 * Un dépôt, son agent, une réception IKEA (`B-1`, `B-2`), une réception d'un
 * autre client dans le même dépôt (`OTHER-1`) et une réception d'un dépôt que
 * l'agent ne sert pas — de quoi tester constat, isolation et conflits.
 */
final class Receptions
{
    public static function scenario(): object
    {
        $organizationId = authOrganization()->id;
        $agency = Agency::factory()->create(['organization_id' => $organizationId]);
        $depot = Depot::factory()->forAgency($agency)->create();
        $elsewhere = Depot::factory()->forAgency($agency)->create();
        $ikea = Customer::factory()->create(['organization_id' => $organizationId, 'code' => 'ikea-'.uniqid()]);
        $other = Customer::factory()->create(['organization_id' => $organizationId]);

        $agent = User::factory()->create();
        $membership = OrganizationUser::create(['organization_id' => $organizationId, 'user_id' => $agent->id, 'status' => 'active']);
        $membership->roles()->attach(Role::where('organization_id', $organizationId)->where('code', RoleSeeder::DEPOT_AGENT_CODE)->value('id'), ['id' => (string) str()->ulid()]);
        DepotUser::create(['organization_user_id' => $membership->id, 'depot_id' => $depot->id]);

        return (object) [
            'organizationId' => $organizationId,
            'depot' => $depot,
            'agent' => $agent,
            'reception' => self::reception($ikea, $depot, '45879', ['B-1', 'B-2']),
            'otherReception' => self::reception($other, $depot, '45879', ['OTHER-1']),
            'foreignReception' => self::reception($ikea, $elsewhere, '99999', ['F-1']),
        ];
    }

    /**
     * @param  list<string>  $barcodes
     */
    public static function reception(Customer $customer, Depot $depot, string $number, array $barcodes): Reception
    {
        $order = Order::factory()->create(['organization_id' => $customer->organization_id, 'customer_id' => $customer->id, 'depot_id' => $depot->id]);
        $reception = Reception::create([
            'organization_id' => $customer->organization_id, 'customer_id' => $customer->id, 'depot_id' => $depot->id,
            'external_number' => $number, 'status' => 'expected',
        ]);

        foreach ($barcodes as $barcode) {
            $package = Package::factory()->create(['order_id' => $order->id, 'barcode' => $barcode]);
            ReceptionPackage::create(['reception_id' => $reception->id, 'package_id' => $package->id]);
        }

        return $reception;
    }
}
