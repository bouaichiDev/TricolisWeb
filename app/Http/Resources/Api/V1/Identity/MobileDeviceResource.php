<?php

declare(strict_types=1);

namespace App\Http\Resources\Api\V1\Identity;

use App\Modules\Mobile\Models\MobileDevice;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Un appareil pour le back-office : de quoi le reconnaître et le révoquer. `device_uid` ne sort pas : il ne sert qu'à la connexion.
 *
 * @mixin MobileDevice
 */
class MobileDeviceResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'platform' => $this->platform,
            'appVersion' => $this->app_version,
            'lastSeenAt' => $this->last_seen_at?->toIso8601String(),
            'revokedAt' => $this->revoked_at?->toIso8601String(),
            'createdAt' => $this->created_at?->toIso8601String(),
            'user' => ['id' => $this->user_id, 'fullName' => $this->user?->fullName(), 'email' => $this->user?->email],
        ];
    }
}
