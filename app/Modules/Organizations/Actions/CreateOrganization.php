<?php

declare(strict_types=1);

namespace App\Modules\Organizations\Actions;

use App\Modules\CustomerPortal\Actions\ProvisionCustomerPortalRoles;
use App\Modules\Identity\Models\User;
use App\Modules\Mobile\Actions\ProvisionMobileRoles;
use App\Modules\Organizations\Models\Organization;
use App\Modules\Organizations\Models\OrganizationUser;
use App\Modules\Organizations\Support\OrganizationClock;
use App\Modules\ProviderPortal\Actions\ProvisionProviderPortalRoles;
use App\Modules\Resources\Actions\SeedSystemResourceReferentials;
use App\Modules\Resources\Actions\SeedUnavailabilityReasons;
use App\Modules\Types\Actions\SeedSystemTypes;
use App\Shared\Enums\OrganizationStatus;
use App\Shared\Enums\UserStatus;
use Illuminate\Support\Facades\DB;

/**
 * Crée une organisation : l'auteur en devient propriétaire et membre principal, dans
 * la même transaction, avec les types système et les rôles des portails et du mobile.
 */
final readonly class CreateOrganization
{
    /**
     * @param  array<string, mixed>  $validated  champs validés de `StoreOrganizationRequest`
     */
    public function execute(array $validated, User $author): Organization
    {
        return DB::transaction(static function () use ($validated, $author): Organization {
            $organization = Organization::create([
                'code' => $validated['code'],
                'name' => $validated['name'],
                'legal_name' => $validated['legalName'] ?? null,
                'registration_number' => $validated['registrationNumber'] ?? null,
                'tax_number' => $validated['taxNumber'] ?? null,
                'email' => $validated['email'] ?? null,
                'phone' => $validated['phone'] ?? null,
                'preferred_language' => $validated['preferredLanguage'] ?? 'fr',
                'timezone' => $validated['timezone'] ?? OrganizationClock::defaultTimezone(),
                'currency_code' => $validated['currencyCode'] ?? 'EUR',
                'status' => $validated['status'] ?? OrganizationStatus::PENDING->value,
                'settings' => $validated['settings'] ?? [],
            ]);

            OrganizationUser::create([
                'organization_id' => $organization->id,
                'user_id' => $author->id,
                'is_owner' => true,
                'is_primary' => true,
                'status' => UserStatus::ACTIVE,
                'joined_at' => now(),
            ]);

            // Le menu de base est posé dans la même transaction : une
            // organisation créée sans lui n'aurait rien à montrer dans son
            // écran de réglage, et son administrateur ne saurait pas quelles
            // entrées existent.
            // Sans ses sources structurelles, l'organisation ne pourrait ni
            // creer un vehicule ni classer un colis.
            app(SeedSystemTypes::class)->execute($organization->id);
            app(SeedSystemResourceReferentials::class)->execute($organization->id);
            app(SeedUnavailabilityReasons::class)->execute($organization->id);
            app(ProvisionCustomerPortalRoles::class)->execute($organization->id);
            app(ProvisionProviderPortalRoles::class)->execute($organization->id);
            app(ProvisionMobileRoles::class)->execute($organization->id);

            return $organization;
        });
    }
}
