<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Actions;

use App\Modules\Identity\Models\User;
use App\Modules\Mobile\Exceptions\MobileLoginRefused;
use App\Modules\Mobile\Models\MobileDevice;
use Illuminate\Support\Facades\Config;
use Illuminate\Support\Facades\DB;

/**
 * L'appareil d'une connexion, retrouvé ou enregistré. Révoqué : refusé. Neuf ou oublié au-delà de la durée d'un jeton :
 * il prend une place, dans la limite de `mobile_security.max_active_devices`, car `deviceUid` est choisi par le client.
 * Le compte est verrouillé le temps du calcul : deux connexions simultanées ne dépassent pas le plafond.
 */
final readonly class RegisterMobileDevice
{
    /**
     * @param  array{deviceUid: string, deviceName: string, platform: string, appVersion?: string|null}  $data
     */
    public function execute(User $user, string $organizationId, array $data): MobileDevice
    {
        return DB::transaction(static function () use ($user, $organizationId, $data): MobileDevice {
            User::whereKey($user->id)->lockForUpdate()->first();
            $device = MobileDevice::firstOrNew(['user_id' => $user->id, 'device_uid' => $data['deviceUid']]);

            if ($device->exists && $device->isRevoked()) {
                throw MobileLoginRefused::denied();
            }

            $limit = Config::integer('mobile_security.max_active_devices', 5);
            if (! $device->holdsPlace() && MobileDevice::where('user_id', $user->id)->holdingPlace()->count() >= $limit) {
                throw MobileLoginRefused::deviceLimit($limit);
            }

            $device->fill([
                'organization_id' => $organizationId, 'name' => $data['deviceName'], 'platform' => $data['platform'],
                'app_version' => $data['appVersion'] ?? null, 'last_seen_at' => now(),
            ])->save();

            return $device;
        });
    }
}
