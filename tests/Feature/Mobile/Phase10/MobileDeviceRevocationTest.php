<?php

use App\Modules\Audit\Models\AuditLog;
use App\Modules\Mobile\Models\MobileDevice;
use App\Modules\Organizations\Models\Organization;
use Illuminate\Support\Facades\Config;
use Laravel\Sanctum\PersonalAccessToken;
use Tests\Support\MobileUsers;

/**
 * La révocation d'un appareil au back-office, promise par `config/mobile.php` et `audit-stockage.md`. Le serveur ne fait
 * qu'y fermer l'accès : rien n'est demandé à l'appareil, qui garde sa file et ses fichiers.
 */
beforeEach(function (): void {
    $this->seed();
    $this->org = authOrganization();
    $this->admin = ['X-Organization-Id' => $this->org->id];
    [$this->agent] = MobileUsers::depotAgent($this->org);
    $this->login = function (string $uid, string $email = 'agent@depot.test') {
        app('auth')->forgetGuards();

        return MobileUsers::login($this, $email, ['deviceUid' => $uid]);
    };
    $this->asApp = function (string $token, string $url = '/api/v1/mobile/auth/me') {
        app('auth')->forgetGuards();

        return $this->withHeaders(['Authorization' => "Bearer {$token}"])->getJson($url);
    };
    $this->asAdmin = function () {
        app('auth')->forgetGuards();
        $this->withoutToken();

        return $this->actingAs(authUser())->withHeaders($this->admin);
    };
    $this->device = fn (string $uid): MobileDevice => MobileDevice::where('device_uid', $uid)->sole();
});

it('liste les appareils de l’organisation, et ceux d’un membre', function (): void {
    ($this->login)('telephone-a')->assertOk();
    MobileUsers::depotAgent($this->org, 'autre@depot.test');
    ($this->login)('telephone-b', 'autre@depot.test')->assertOk();
    $elsewhere = Organization::factory()->create();
    $foreign = ($this->device)('telephone-b')->replicate();
    $foreign->forceFill(['organization_id' => $elsewhere->id, 'device_uid' => 'telephone-c'])->save();

    $all = ($this->asAdmin)()->getJson('/api/v1/mobile-devices')->assertOk();
    $one = ($this->asAdmin)()->getJson('/api/v1/mobile-devices?userId='.$this->agent->user_id)->assertOk();

    expect(collect($all->json('data'))->pluck('name')->count())->toBe(2)
        ->and($one->json('data'))->toHaveCount(1)
        ->and($one->json('data.0.id'))->toBe(($this->device)('telephone-a')->id)
        ->and($one->json('data.0.user.email'))->toBe('agent@depot.test')
        ->and($one->json('data.0.platform'))->toBe('android')
        ->and($one->json('data.0.revokedAt'))->toBeNull()
        // L'identifiant choisi par l'appareil ne sert qu'à la connexion.
        ->and($one->getContent())->not->toContain('telephone-a');
});

it('exige sa permission, à la lecture comme à la révocation', function (): void {
    ($this->login)('telephone-a')->assertOk();
    $member = MobileUsers::member($this->org, 'driver', 'simple@back.test');
    $role = organizationRole($this->org, 'lecteur');
    giveRoles($this->org->id, $member->user_id, [$role]);
    app('auth')->forgetGuards();
    $as = fn () => $this->actingAs($member->user)->withHeaders($this->admin);
    $device = ($this->device)('telephone-a');

    $as()->getJson('/api/v1/mobile-devices')->assertForbidden();
    $as()->postJson("/api/v1/mobile-devices/{$device->id}/revoke")->assertForbidden();
    expect($device->fresh()->revoked_at)->toBeNull();

    givePermissions($role, ['mobile_devices.manage']);

    $as()->getJson('/api/v1/mobile-devices')->assertOk();
    $as()->postJson("/api/v1/mobile-devices/{$device->id}/revoke")->assertOk();
    expect($device->fresh()->revoked_at)->not->toBeNull();
});

it('ne connaît pas l’appareil d’une autre organisation', function (): void {
    ($this->login)('telephone-a')->assertOk();
    $device = ($this->device)('telephone-a');
    $elsewhere = Organization::factory()->create();
    $device->forceFill(['organization_id' => $elsewhere->id])->save();

    ($this->asAdmin)()->postJson("/api/v1/mobile-devices/{$device->id}/revoke")->assertNotFound();

    expect($device->fresh()->revoked_at)->toBeNull();
});

it('révoque : date posée, jetons de cet appareil supprimés et seulement eux, geste audité une seule fois', function (): void {
    $first = ($this->login)('telephone-a')->assertOk()->json('data.token');
    $second = ($this->login)('telephone-a')->assertOk()->json('data.token');
    $otherDevice = ($this->login)('telephone-b')->assertOk()->json('data.token');
    $backOffice = $this->agent->user->createToken('navigateur')->plainTextToken;
    $device = ($this->device)('telephone-a');

    $response = ($this->asAdmin)()->postJson("/api/v1/mobile-devices/{$device->id}/revoke")->assertOk();
    ($this->asAdmin)()->postJson("/api/v1/mobile-devices/{$device->id}/revoke")->assertOk();

    expect($response->json('data.revokedAt'))->not->toBeNull()
        ->and($device->fresh()->revoked_at)->not->toBeNull()
        ->and(PersonalAccessToken::findToken($first))->toBeNull()
        ->and(PersonalAccessToken::findToken($second))->toBeNull()
        ->and(PersonalAccessToken::findToken($otherDevice))->not->toBeNull()
        ->and(PersonalAccessToken::findToken($backOffice))->not->toBeNull();
    $audit = AuditLog::where('action', 'mobile_device.revoked')->sole();
    expect($audit->entity_id)->toBe($device->id)
        ->and($audit->user_id)->toBe(authUser()->id)
        ->and($audit->organization_id)->toBe($this->org->id)
        ->and($audit->new_values['tokensDeleted'])->toBe(2);
    ($this->asApp)($otherDevice)->assertOk();
});

it('ne dit à l’appareil que ce que le contrat prévoit : 401 sans jeton, 403 access_revoked pour un jeton survivant, connexion refusée', function (): void {
    $token = ($this->login)('telephone-a')->assertOk()->json('data.token');
    $device = ($this->device)('telephone-a');
    // Un jeton créé pendant la révocation : l'appareil révoqué le refuse quand même.
    $survivor = PersonalAccessToken::findToken($token)->replicate();

    ($this->asAdmin)()->postJson("/api/v1/mobile-devices/{$device->id}/revoke")->assertOk();

    ($this->asApp)($token)->assertUnauthorized();
    $survivor->fill(['token' => hash('sha256', 'survivant')])->save();
    ($this->asApp)($survivor->id.'|survivant')->assertForbidden()->assertJsonPath('code', 'access_revoked');
    ($this->login)('telephone-a')->assertForbidden()->assertJsonPath('code', 'mobile_access_denied');
});

it('plafonne les appareils actifs d’un compte, avec un refus clair qui n’écrit rien', function (): void {
    Config::set('mobile_security.max_active_devices', 2);
    ($this->login)('telephone-a')->assertOk();
    ($this->login)('telephone-b')->assertOk();
    $tokens = PersonalAccessToken::count();

    $refused = ($this->login)('telephone-c')->assertForbidden()->assertJsonPath('code', 'device_limit_reached');

    expect($refused->json('message'))->toContain('2')->toContain('révoquer')
        ->and(MobileDevice::where('device_uid', 'telephone-c')->exists())->toBeFalse()
        ->and(PersonalAccessToken::count())->toBe($tokens);
    // Un appareil déjà connu se reconnecte, un autre compte n'est pas touché.
    ($this->login)('telephone-a')->assertOk();
    MobileUsers::depotAgent($this->org, 'autre@depot.test');
    ($this->login)('telephone-z', 'autre@depot.test')->assertOk();
});

it('libère une place à la révocation, et ne compte pas un appareil dont les jetons ont expiré', function (): void {
    Config::set('mobile_security.max_active_devices', 2);
    ($this->login)('telephone-a')->assertOk();
    ($this->login)('telephone-b')->assertOk();
    ($this->login)('telephone-c')->assertForbidden();

    ($this->asAdmin)()->postJson('/api/v1/mobile-devices/'.($this->device)('telephone-a')->id.'/revoke')->assertOk();
    ($this->login)('telephone-c')->assertOk();
    ($this->login)('telephone-d')->assertForbidden();

    MobileDevice::where('device_uid', 'telephone-b')->update(['last_seen_at' => now()->subMinutes(Config::integer('mobile.token_ttl_minutes') + 1)]);

    ($this->login)('telephone-d')->assertOk();
    // L'appareil oublié revient : il repasse par le plafond.
    ($this->login)('telephone-b')->assertForbidden()->assertJsonPath('code', 'device_limit_reached');
});
