<?php

declare(strict_types=1);

namespace App\Policies;

use App\Modules\Identity\Models\User;
use App\Modules\Mobile\Models\MobileDevice;
use Illuminate\Auth\Access\Response;

/**
 * Les appareils mobiles de l'organisation : les voir et les révoquer tiennent à une seule permission, car révoquer
 * suppose de voir. L'appareil d'une autre organisation « n'existe pas ».
 */
class MobileDevicePolicy extends BaseOrganizationPolicy
{
    public const string PERMISSION = 'mobile_devices.manage';

    public function viewAny(User $user, ?string $organizationId = null): bool
    {
        return $this->hasPermission($user, $organizationId, self::PERMISSION);
    }

    public function revoke(User $user, MobileDevice $device): Response|bool
    {
        if (! $this->seesOrganization($user, $device->organization_id)) {
            return $this->notFound();
        }

        return $this->hasPermission($user, $device->organization_id, self::PERMISSION);
    }
}
