<?php

declare(strict_types=1);

namespace App\Http\Resources\Api\V1\Auth;

use App\Modules\Identity\Models\User;
use App\Modules\Organizations\Support\OrganizationClock;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin User */
class UserResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'firstName' => $this->first_name,
            'lastName' => $this->last_name,
            'fullName' => $this->fullName(),
            'email' => $this->email,
            'phone' => $this->phone,
            'preferredLanguage' => $this->preferred_language,
            'status' => $this->status?->value,
            'emailVerifiedAt' => $this->email_verified_at,
            'lastLoginAt' => $this->last_login_at,
            'createdAt' => $this->created_at,
            'updatedAt' => $this->updated_at,
            'organizations' => $this->whenLoaded('organizationUsers', fn () => $this->organizationUsers->map(fn ($membership) => [
                'id' => $membership->organization->id,
                'code' => $membership->organization->code,
                'name' => $membership->organization->name,
                // Le fuseau d'affichage du back-office : celui de l'organisation active.
                'timezone' => OrganizationClock::timezoneOf($membership->organization),
                'isOwner' => $membership->is_owner,
                'isPrimary' => $membership->is_primary,
                // La barre latérale porte le logo de l'organisation active, et
                // elle est rendue avant toute autre requête. Sans ce booléen,
                // elle devrait charger la fiche entière — quatre-vingts champs
                // pour savoir s'il faut demander une image — ou tenter le
                // téléchargement à l'aveugle et accepter un 404 par
                // organisation sans logo.
                //
                // Le chemin du fichier ne sort toujours pas : il révélerait la
                // disposition du disque, et l'écran n'en a pas besoin.
                'hasLogo' => $membership->organization->logo_path !== null,
                // `scope` et `isSystem` accompagnent chaque rôle : le frontend
                // en a besoin pour distinguer l'administration de la plateforme
                // de celle d'un organisme, et pour verrouiller les rôles livrés
                // avec l'application. Les déduire d'un code côté client serait
                // exactement la faiblesse que cette phase corrige.
                'roles' => $membership->roles->map(fn ($role) => [
                    'id' => $role->id,
                    'code' => $role->code,
                    'name' => $role->name,
                    'scope' => $role->scope,
                    'isSystem' => (bool) $role->is_system,
                ]),
                'permissions' => $membership->roles->flatMap->permissions->unique('id')->values()->map(fn ($permission) => ['id' => $permission->id, 'code' => $permission->code]),
                'agencies' => $membership->organization->agencies->map(fn ($agency) => ['id' => $agency->id, 'code' => $agency->code, 'name' => $agency->name]),
            ])),
        ];
    }
}
