<?php

declare(strict_types=1);

namespace App\Http\Middleware;

use App\Modules\Identity\Models\User;
use App\Modules\Mobile\Models\MobileDevice;
use App\Modules\Mobile\Services\CurrentMobileContext;
use App\Modules\Mobile\Services\MobileAccess;
use App\Modules\Mobile\Support\MobileToken;
use App\Modules\Organizations\Models\OrganizationUser;
use Closure;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Chaîne de sécurité de l'application mobile, revérifiée à chaque requête :
 *
 * ```
 * jeton mobile → compte autorisé → appareil du compte, non révoqué
 *   → appartenance active dans une organisation ouverte → permission mobile
 * ```
 *
 * Tout refus répond 403 `access_revoked` : l'application revient à la connexion
 * en gardant ses opérations en attente. Le code est explicite : un 403 sans code
 * (proxy, droit métier d'une route) n'est pas une révocation pour l'appareil.
 */
final readonly class EnsureMobileContext
{
    public const string REVOKED = 'access_revoked';

    public function __construct(private CurrentMobileContext $context, private MobileAccess $access) {}

    public function handle(Request $request, Closure $next): Response
    {
        /** @var User|null $user */
        $user = $request->user();
        $token = $user?->currentAccessToken();
        $deviceId = MobileToken::deviceIdOf($token);
        $organizationId = MobileToken::organizationIdOf($token);

        if ($user === null || $deviceId === null || $organizationId === null || ! $user->status->allowsLogin()) {
            return self::deny();
        }

        $device = MobileDevice::whereKey($deviceId)->where('user_id', $user->id)->first();
        $membership = OrganizationUser::with('user')->where('organization_id', $organizationId)->where('user_id', $user->id)->first();

        if ($device === null || $device->isRevoked() || $membership === null || ! $this->access->isOpen($membership)) {
            return self::deny();
        }

        $permissions = $this->access->permissionsFor($membership);

        if (! $this->access->hasMobileAccess($permissions)) {
            return self::deny();
        }

        if ($device->last_seen_at === null || $device->last_seen_at->lt(now()->subMinute())) {
            $device->forceFill(['last_seen_at' => now()])->saveQuietly();
        }

        $this->context->set($membership, $device, $permissions);

        return $next($request);
    }

    public static function deny(): JsonResponse
    {
        return response()->json(
            ['message' => 'Votre accès à l’application est fermé.', 'code' => self::REVOKED],
            JsonResponse::HTTP_FORBIDDEN,
        );
    }
}
