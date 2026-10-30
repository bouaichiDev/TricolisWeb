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
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;

/**
 * Connexion de l'application : identifiants, appartenance ouverte avec une
 * permission mobile, appareil enregistré (ou retrouvé) et non révoqué.
 *
 * Cinq essais par minute pour une même adresse depuis une même IP. Un compte
 * sans accès mobile est refusé sans dire pourquoi. Plusieurs organisations :
 * 409 `organization_selection_required`, l'application renvoie son choix.
 */
final readonly class LoginMobileUser
{
    public function __construct(private RateLimiter $limiter, private MobileAccess $access) {}

    /**
     * @param  array{email: string, password: string, organizationId?: string|null, deviceUid: string, deviceName: string, platform: string, appVersion?: string|null}  $data
     * @return array{token: string, membership: OrganizationUser, device: MobileDevice}
     */
    public function execute(Request $request, array $data): array
    {
        $email = mb_strtolower(trim($data['email']));
        $key = 'mobile-login:'.$request->ip().'|'.$email;

        if ($this->limiter->tooManyAttempts($key, 5)) {
            throw ValidationException::withMessages(['email' => [sprintf('Trop de tentatives. Réessayez dans %d secondes.', $this->limiter->availableIn($key))]]);
        }

        $user = User::where('email', $email)->first();

        if ($user === null || ! Hash::check($data['password'], (string) $user->password)) {
            $this->limiter->hit($key, 60);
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
        $device = MobileDevice::firstOrNew(['user_id' => $user->id, 'device_uid' => $data['deviceUid']]);

        if ($device->exists && $device->isRevoked()) {
            throw MobileLoginRefused::denied();
        }

        $device->fill([
            'organization_id' => $membership->organization_id, 'name' => $data['deviceName'], 'platform' => $data['platform'],
            'app_version' => $data['appVersion'] ?? null, 'last_seen_at' => now(),
        ])->save();

        $this->limiter->clear($key);
        $user->forceFill(['last_login_at' => now()])->save();
        $token = $user->createToken(MobileToken::NAME, MobileToken::abilitiesFor($device->id, $membership->organization_id), MobileToken::expiresAt());

        return ['token' => $token->plainTextToken, 'membership' => $membership, 'device' => $device];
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
