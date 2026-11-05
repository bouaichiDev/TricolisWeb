<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Actions;

use App\Modules\Identity\Models\User;
use App\Modules\Mobile\Exceptions\MobileLoginRefused;
use App\Modules\Mobile\Models\MobileDevice;
use App\Modules\Mobile\Services\MobileAccess;
use App\Modules\Mobile\Support\MobileToken;
use App\Modules\Organizations\Models\OrganizationUser;
use Illuminate\Cache\RateLimiter;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Config;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;

/**
 * Connexion de l'application : identifiants, appartenance ouverte avec une
 * permission mobile, appareil enregistré (ou retrouvé), non révoqué, dans le
 * plafond du compte (`RegisterMobileDevice`).
 *
 * Cinq essais par minute pour une même adresse depuis une même IP, et une borne
 * par adresse seule : changer d'IP n'ouvre pas d'autres essais sur un compte. Une
 * adresse inconnue coûte le même hachage qu'une connue : le temps de réponse ne dit
 * pas qui a un compte. Un compte sans accès mobile est refusé sans dire pourquoi.
 * Plusieurs organisations : 409 `organization_selection_required`, l'application
 * renvoie son choix.
 */
final readonly class LoginMobileUser
{
    public function __construct(private RateLimiter $limiter, private MobileAccess $access, private RegisterMobileDevice $devices) {}

    /**
     * @param  array{email: string, password: string, organizationId?: string|null, deviceUid: string, deviceName: string, platform: string, appVersion?: string|null}  $data
     * @return array{token: string, membership: OrganizationUser, device: MobileDevice}
     */
    public function execute(Request $request, array $data): array
    {
        $email = mb_strtolower(trim($data['email']));
        $key = 'mobile-login:'.$request->ip().'|'.$email;
        $emailKey = 'mobile-login-email:'.$email;

        foreach ([$key => 5, $emailKey => Config::integer('mobile_security.logins_per_email_per_minute', 20)] as $counter => $attempts) {
            if ($this->limiter->tooManyAttempts($counter, $attempts)) {
                throw ValidationException::withMessages(['email' => [sprintf('Trop de tentatives. Réessayez dans %d secondes.', $this->limiter->availableIn($counter))]]);
            }
        }

        $user = User::where('email', $email)->first();

        if (! $this->passwordMatches($user, $data['password'])) {
            $this->limiter->hit($key, 60);
            $this->limiter->hit($emailKey, 60);
            Log::warning('Mobile authentication failed.', ['email_hash' => hash('sha256', $email), 'ip' => $request->ip()]);

            throw ValidationException::withMessages(['email' => ['Adresse e-mail ou mot de passe incorrect.']]);
        }

        $memberships = OrganizationUser::with(['organization', 'roles.permissions'])->where('user_id', $user->id)->get()
            ->filter(fn (OrganizationUser $membership): bool => $this->access->isOpen($membership)
                && $this->access->hasMobileAccess($this->access->permissionsFor($membership)))
            ->values();

        if (! $user->status->allowsLogin() || $memberships->isEmpty()) {
            throw MobileLoginRefused::denied();
        }

        $membership = $this->choose($memberships->all(), $data['organizationId'] ?? null);
        $device = $this->devices->execute($user, $membership->organization_id, $data);

        $this->limiter->clear($key);
        $user->forceFill(['last_login_at' => now()])->save();
        $token = $user->createToken(MobileToken::NAME, MobileToken::abilitiesFor($device->id, $membership->organization_id), MobileToken::expiresAt());

        return ['token' => $token->plainTextToken, 'membership' => $membership, 'device' => $device];
    }

    /** Sans hachage à vérifier, on en calcule un : `make` coûte ce que coûte `check`. */
    private function passwordMatches(?User $user, string $password): bool
    {
        $hash = (string) $user?->password;
        if ($hash === '') {
            Hash::make($password);

            return false;
        }

        return Hash::check($password, $hash);
    }

    /**
     * @param  list<OrganizationUser>  $memberships
     */
    private function choose(array $memberships, ?string $organizationId): OrganizationUser
    {
        if ($organizationId !== null) {
            foreach ($memberships as $membership) {
                if ($membership->organization_id === $organizationId) {
                    return $membership;
                }
            }

            throw ValidationException::withMessages(['organizationId' => ['Ce compte n’a pas accès à cette organisation.']]);
        }

        if (count($memberships) > 1) {
            throw MobileLoginRefused::chooseOrganization(array_map(
                static fn (OrganizationUser $membership): array => ['id' => $membership->organization_id, 'name' => (string) $membership->organization?->name],
                $memberships,
            ));
        }

        return $memberships[0];
    }
}
