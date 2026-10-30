<?php

declare(strict_types=1);

namespace App\Http\Resources\Api\V1\Depots;

use App\Modules\Receptions\Models\DepotUser;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Un agent rattaché à un dépôt : son appartenance et son nom.
 *
 * @mixin DepotUser
 */
class DepotUserResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        $user = $this->membership?->user;

        return [
            'id' => $this->id,
            'depotId' => $this->depot_id,
            'organizationUserId' => $this->organization_user_id,
            'user' => $user === null ? null : ['id' => $user->id, 'firstName' => $user->first_name, 'lastName' => $user->last_name, 'email' => $user->email],
            'createdAt' => $this->created_at?->toIso8601String(),
        ];
    }
}
