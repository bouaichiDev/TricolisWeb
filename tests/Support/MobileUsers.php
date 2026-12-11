<?php

declare(strict_types=1);

namespace Tests\Support;

use App\Modules\Agencies\Models\Agency;
use App\Modules\Agencies\Models\Depot;
use App\Modules\Drivers\Models\Driver;
use App\Modules\Identity\Models\Role;
use App\Modules\Identity\Models\User;
use App\Modules\Organizations\Models\Organization;
use App\Modules\Organizations\Models\OrganizationUser;
use App\Modules\Receptions\Models\DepotUser;
use Database\Seeders\RoleSeeder;
use Illuminate\Testing\TestResponse;

/**
 * Comptes mobiles de test : un agent rattaché à un dépôt, un chauffeur lié à
 * sa fiche, et la connexion telle que l'application la fait.
 */
final class MobileUsers
{
    public const string PASSWORD = 'password';

    public static function member(Organization $organization, string $roleCode, string $email): OrganizationUser
    {
        $user = User::factory()->create(['email' => $email]);
        $membership = OrganizationUser::create(['organization_id' => $organization->id, 'user_id' => $user->id, 'status' => 'active']);
        $membership->roles()->attach(Role::where('organization_id', $organization->id)->where('code', $roleCode)->value('id'), ['id' => (string) str()->ulid()]);

        return $membership;
    }

    /**
     * @return array{0: OrganizationUser, 1: Depot}
     */
    public static function depotAgent(Organization $organization, string $email = 'agent@depot.test'): array
    {
        $membership = self::member($organization, RoleSeeder::DEPOT_AGENT_CODE, $email);
        $depot = Depot::factory()->forAgency(Agency::factory()->create(['organization_id' => $organization->id]))->create();
        DepotUser::create(['organization_user_id' => $membership->id, 'depot_id' => $depot->id]);

        return [$membership, $depot];
    }

    /**
     * @return array{0: OrganizationUser, 1: Driver}
     */
    public static function driver(Organization $organization, string $email = 'chauffeur@depot.test'): array
    {
        $membership = self::member($organization, RoleSeeder::DRIVER_CODE, $email);
        $driver = Driver::factory()->forOrganization($organization)->create(['user_id' => $membership->user_id]);

        return [$membership, $driver];
    }

    /**
     * @param  array<string, mixed>  $extra
     */
    public static function login(mixed $test, string $email, array $extra = []): TestResponse
    {
        return $test->postJson('/api/v1/mobile/auth/login', [
            'email' => $email, 'password' => self::PASSWORD, 'deviceUid' => 'device-'.md5($email), 'deviceName' => 'Pixel test',
            'platform' => 'android', 'appVersion' => '1.0.0', ...$extra,
        ]);
    }

    /**
     * @return array<string, string>
     */
    public static function headers(mixed $test, string $email): array
    {
        $token = self::login($test, $email)->assertOk()->json('data.token');
        app('auth')->forgetGuards();

        return ['Authorization' => 'Bearer '.$token];
    }
}
