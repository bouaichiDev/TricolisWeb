<?php

use App\Modules\Identity\Models\User;
use App\Modules\Mobile\Models\MobileDevice;
use App\Modules\Organizations\Models\OrganizationUser;
use App\Shared\Enums\UserStatus;
use Database\Seeders\RoleSeeder;
use Laravel\Sanctum\PersonalAccessToken;
use Tests\Support\MobileUsers;
use Tests\Support\ProviderPortal;

/**
 * Connexion mobile : l'espace (dépôt, chauffeur) vient des permissions, le
 * périmètre du serveur ; chaque maillon est revérifié à chaque requête.
 */
beforeEach(function (): void {
    $this->seed();
    $this->org = authOrganization();
    [$this->agent, $this->depot] = MobileUsers::depotAgent($this->org);
    [$this->driverMember, $this->driver] = MobileUsers::driver($this->org);
});

it('ouvre l’espace dépôt à l’agent, avec ses dépôts, et enregistre l’appareil', function (): void {
    MobileUsers::login($this, 'agent@depot.test')->assertOk()
        ->assertJsonPath('data.spaces', ['depot'])
        ->assertJsonPath('data.depots.0.id', $this->depot->id)
        ->assertJsonPath('data.driver', null)
        ->assertJsonPath('data.organization.id', $this->org->id);

    expect(MobileDevice::where('user_id', $this->agent->user_id)->sole()->platform)->toBe('android');
});

it('ouvre l’espace chauffeur au chauffeur lié à sa fiche', function (): void {
    MobileUsers::login($this, 'chauffeur@depot.test')->assertOk()
        ->assertJsonPath('data.spaces', ['driver'])
        ->assertJsonPath('data.driver.id', $this->driver->id);
});

it('refuse sans le dire un compte sans accès mobile', function (): void {
    User::factory()->create(['email' => 'bureau@depot.test']);

    MobileUsers::login($this, 'bureau@depot.test')->assertForbidden()->assertJsonPath('code', 'mobile_access_denied');
});

it('coupe l’accès à la requête suivante quand un maillon tombe', function (string $link): void {
    $headers = MobileUsers::headers($this, 'agent@depot.test');
    $this->withHeaders($headers)->getJson('/api/v1/mobile/auth/me')->assertOk();

    match ($link) {
        'appareil révoqué' => MobileDevice::query()->update(['revoked_at' => now()]),
        'compte désactivé' => User::whereKey($this->agent->user_id)->update(['status' => UserStatus::DISABLED->value]),
        'appartenance inactive' => OrganizationUser::whereKey($this->agent->id)->update(['status' => UserStatus::DISABLED->value]),
    };
    app('auth')->forgetGuards();

    $this->withHeaders($headers)->getJson('/api/v1/mobile/auth/me')->assertForbidden()->assertJsonPath('code', 'mobile_access_revoked');
})->with(['appareil révoqué', 'compte désactivé', 'appartenance inactive']);

it('sépare les jetons : mobile refusé par l’interne, interne refusé par le mobile', function (): void {
    $mobile = MobileUsers::headers($this, 'agent@depot.test');

    $this->withHeaders($mobile + ['X-Organization-Id' => $this->org->id])->getJson('/api/v1/orders')->assertForbidden();
    app('auth')->forgetGuards();
    $this->withHeaders(ProviderPortal::bearer(ProviderPortal::internalToken(authUser())))->getJson('/api/v1/mobile/auth/me')
        ->assertForbidden()->assertJsonPath('code', 'mobile_access_revoked');
});

it('freine les essais de mot de passe', function (): void {
    foreach (range(1, 5) as $ignored) {
        MobileUsers::login($this, 'agent@depot.test', ['password' => 'mauvais'])->assertUnprocessable();
    }

    MobileUsers::login($this, 'agent@depot.test')->assertUnprocessable()->assertJsonValidationErrors('email');
});

it('révoque le jeton à la déconnexion', function (): void {
    $headers = MobileUsers::headers($this, 'agent@depot.test');

    $this->withHeaders($headers)->postJson('/api/v1/mobile/auth/logout')->assertNoContent();
    app('auth')->forgetGuards();
    $this->withHeaders($headers)->getJson('/api/v1/mobile/auth/me')->assertUnauthorized();
});

it('refuse un compte à qui aucun dépôt ni aucune tournée n’est affecté, sans laisser de jeton', function (): void {
    MobileUsers::member(authOrganization(), RoleSeeder::DEPOT_AGENT_CODE, 'seul@depot.test');

    MobileUsers::login($this, 'seul@depot.test')->assertForbidden()->assertJsonPath('code', 'mobile_nothing_assigned');

    expect(PersonalAccessToken::where('tokenable_id', User::where('email', 'seul@depot.test')->value('id'))->count())->toBe(0);
});
