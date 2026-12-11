<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Identity\Models\User;
use App\Modules\Mobile\Models\MobileDevice;
use App\Modules\Mobile\Support\MobileToken;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\PersonalAccessToken;

/**
 * Ferme un appareil du back-office : `revoked_at`, et ses jetons, seulement les siens (le compte garde ses autres
 * appareils et sa session web). Un jeton oublié resterait refusé (`EnsureMobileContext`). Le serveur ne demande rien à
 * l'appareil : il perd sa session (401), sa reconnexion est refusée, et il garde sa file et ses fichiers.
 * Rejouer ne fait rien, et ne laisse pas une seconde trace.
 */
final readonly class RevokeMobileDevice
{
    public const string AUDIT_ACTION = 'mobile_device.revoked';

    public function __construct(private WriteAuditLog $audit) {}

    public function execute(MobileDevice $device, User $actor, Request $request): MobileDevice
    {
        return DB::transaction(function () use ($device, $actor, $request): MobileDevice {
            $locked = MobileDevice::with('user')->lockForUpdate()->findOrFail($device->id);
            if ($locked->isRevoked()) {
                return $locked;
            }

            $locked->forceFill(['revoked_at' => now()])->save();
            $tokens = PersonalAccessToken::where('tokenable_type', $locked->user->getMorphClass())->where('tokenable_id', $locked->user_id)->where('name', MobileToken::NAME)->get()
                ->filter(static fn (PersonalAccessToken $token): bool => MobileToken::deviceIdOf($token) === $locked->id);
            PersonalAccessToken::whereKey($tokens->modelKeys())->delete();

            $this->audit->execute($locked->organization_id, $actor, self::AUDIT_ACTION, $locked, ['revokedAt' => null], [
                'revokedAt' => $locked->revoked_at?->toIso8601String(), 'userId' => $locked->user_id, 'tokensDeleted' => $tokens->count(),
            ], $request);

            return $locked;
        });
    }
}
