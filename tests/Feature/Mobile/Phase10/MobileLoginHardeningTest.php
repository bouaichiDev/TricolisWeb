<?php

use App\Modules\Identity\Models\User;
use App\Modules\Organizations\Models\Organization;
use App\Shared\Enums\OrganizationStatus;
use Illuminate\Support\Facades\Config;
use Illuminate\Support\Facades\Hash;
use Tests\Support\MobileUsers;

/**
 * Une adresse inconnue coûte autant qu'une adresse connue : le temps de réponse ne dit pas qui a un compte. Et les essais
 * se comptent aussi par adresse seule : changer d'IP n'ouvre pas un nouvel essai sur le même compte. Les messages donnés
 * à qui a le bon mot de passe restent les siens.
 */
beforeEach(function (): void {
    $this->seed();
    [$this->agent] = MobileUsers::depotAgent(authOrganization());
    $this->attempt = function (string $email, string $password, string $ip = '10.0.0.1') {
        app('auth')->forgetGuards();

        return $this->withServerVariables(['REMOTE_ADDR' => $ip])->postJson('/api/v1/mobile/auth/login', [
            'email' => $email, 'password' => $password, 'deviceUid' => 'telephone-a', 'deviceName' => 'Pixel', 'platform' => 'android',
        ]);
    };
});

it('hache le mot de passe même pour une adresse inconnue, et répond comme pour un mauvais mot de passe', function (): void {
    $known = ($this->attempt)('agent@depot.test', 'mauvais')->assertUnprocessable()->json('errors.email');
    Hash::spy();

    $unknown = ($this->attempt)('personne@depot.test', 'mauvais')->assertUnprocessable()->json('errors.email');

    Hash::shouldHaveReceived('make')->once();
    expect($unknown)->toBe($known);
});

it('hache aussi pour un compte sans mot de passe utilisable', function (): void {
    User::whereKey($this->agent->user_id)->update(['password' => '']);
    Hash::spy();

    ($this->attempt)('agent@depot.test', 'mauvais')->assertUnprocessable();

    Hash::shouldHaveReceived('make')->once();
});

it('compte les essais par adresse seule : changer d’IP ne rouvre rien, même avec le bon mot de passe', function (): void {
    Config::set('mobile_security.logins_per_email_per_minute', 3);

    foreach (['10.0.0.1', '10.0.0.2', '10.0.0.3'] as $ip) {
        ($this->attempt)('agent@depot.test', 'mauvais', $ip)->assertUnprocessable()->assertJsonPath('errors.email.0', 'Adresse e-mail ou mot de passe incorrect.');
    }

    $blocked = ($this->attempt)('agent@depot.test', MobileUsers::PASSWORD, '10.0.0.4')->assertUnprocessable();

    expect($blocked->json('errors.email.0'))->toContain('Trop de tentatives');
    // Une autre adresse n'en souffre pas.
    MobileUsers::depotAgent(authOrganization(), 'autre@depot.test');
    ($this->attempt)('autre@depot.test', MobileUsers::PASSWORD, '10.0.0.4')->assertOk();
});

it('garde le compteur IP et adresse', function (): void {
    foreach (range(1, 5) as $ignored) {
        ($this->attempt)('agent@depot.test', 'mauvais')->assertUnprocessable();
    }

    expect(($this->attempt)('agent@depot.test', MobileUsers::PASSWORD)->json('errors.email.0'))->toContain('Trop de tentatives');
    ($this->attempt)('agent@depot.test', MobileUsers::PASSWORD, '10.0.0.9')->assertOk();
});

it('garde les messages utiles au métier pour qui a le bon mot de passe', function (): void {
    Organization::whereKey(authOrganization()->id)->update(['status' => OrganizationStatus::SUSPENDED->value]);

    ($this->attempt)('agent@depot.test', MobileUsers::PASSWORD)->assertForbidden()->assertJsonPath('code', 'mobile_access_denied');
});
