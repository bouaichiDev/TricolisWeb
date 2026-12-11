<?php

declare(strict_types=1);

namespace Database\Seeders\Support;

use App\Modules\Addresses\Models\Address;
use App\Modules\Addresses\Models\EntityAddress;
use App\Modules\Agencies\Models\Agency;
use App\Modules\Agencies\Models\Depot;
use App\Modules\Drivers\Models\Driver;
use App\Modules\Identity\Models\Role;
use App\Modules\Identity\Models\User;
use App\Modules\Identity\Models\UserRole;
use App\Modules\Organizations\Models\Organization;
use App\Modules\Organizations\Models\OrganizationUser;
use App\Modules\Providers\Models\Provider;
use App\Modules\Receptions\Models\DepotUser;
use App\Modules\Stock\Models\StockLocation;
use App\Shared\Database\MorphMap;
use App\Shared\Enums\UserStatus;
use Database\Seeders\RoleSeeder;
use Illuminate\Support\Facades\Hash;

/**
 * Les comptes et les lieux de la démonstration mobile : un agent qui sert un seul dépôt (pas de choix de dépôt à
 * l'écran), un chauffeur lié à sa fiche, un second chauffeur sans compte pour reprendre une tournée.
 */
final readonly class MobileDemoAccounts
{
    private function __construct(
        public Agency $agency,
        public Depot $depot,
        public User $agent,
        public User $driverUser,
        public Driver $driver,
        public Driver $relay,
    ) {}

    public static function for(Organization $organization, string $agentEmail, string $driverEmail, string $password, string $depotCode): self
    {
        $agency = Agency::firstOrCreate(['organization_id' => $organization->id, 'code' => $depotCode], ['name' => 'Agence démo mobile', 'status' => 'active']);
        $depot = Depot::firstOrCreate(['agency_id' => $agency->id, 'code' => $depotCode], ['name' => 'Dépôt démo mobile', 'status' => 'active']);
        // `A-01` se scanne au dépôt par son code-barres `LOC-A01`, et filtre la préparation par son code.
        $quay = Address::firstOrCreate(['code' => 'DEMO-MOBILE-DEPOT'], [...SwissAddressBook::at(0), 'name' => 'Quai du dépôt démo']);
        EntityAddress::firstOrCreate(['entity_type' => MorphMap::DEPOT, 'entity_id' => $depot->id, 'address_id' => $quay->id], ['organization_id' => $organization->id, 'is_default' => true]);
        StockLocation::firstOrCreate(['depot_id' => $depot->id, 'location_code' => 'A-01'], ['barcode' => 'LOC-A01', 'zone_code' => 'A', 'status' => 'active']);

        [$agent, $membership] = self::member($organization, $agentEmail, 'Agent', 'Démo', RoleSeeder::DEPOT_AGENT_CODE, $password);
        DepotUser::firstOrCreate(['organization_user_id' => $membership->id, 'depot_id' => $depot->id]);
        [$driverUser] = self::member($organization, $driverEmail, 'Chauffeur', 'Démo', RoleSeeder::DRIVER_CODE, $password);

        $provider = Provider::firstOrCreate(['organization_id' => $organization->id, 'code' => $depotCode], ['name' => 'Transports démo mobile', 'status' => 'active']);
        $driver = Driver::firstOrCreate(['organization_id' => $organization->id, 'code' => 'DEMO-CHAUFFEUR'], ['provider_id' => $provider->id, 'name' => 'Chauffeur Démo', 'user_id' => $driverUser->id, 'status' => 'active']);
        $relay = Driver::firstOrCreate(['organization_id' => $organization->id, 'code' => 'DEMO-RELAIS'], ['provider_id' => $provider->id, 'name' => 'Relais Démo', 'status' => 'active']);

        return new self($agency, $depot, $agent, $driverUser, $driver, $relay);
    }

    /** @return array{User, OrganizationUser} */
    private static function member(Organization $organization, string $email, string $firstName, string $lastName, string $roleCode, string $password): array
    {
        $user = User::firstOrCreate(['email' => $email], [
            'first_name' => $firstName, 'last_name' => $lastName, 'password' => Hash::make($password),
            'status' => UserStatus::ACTIVE, 'email_verified_at' => now(),
        ]);
        $membership = OrganizationUser::firstOrCreate(['organization_id' => $organization->id, 'user_id' => $user->id], ['status' => UserStatus::ACTIVE, 'joined_at' => now()]);
        UserRole::firstOrCreate(['organization_user_id' => $membership->id, 'role_id' => Role::where('organization_id', $organization->id)->where('code', $roleCode)->value('id')]);

        return [$user, $membership];
    }
}
