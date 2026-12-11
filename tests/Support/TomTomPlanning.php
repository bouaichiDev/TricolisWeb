<?php

declare(strict_types=1);

namespace Tests\Support;

use App\Modules\Addresses\Models\Address;
use App\Modules\Addresses\Models\EntityAddress;
use App\Modules\Agencies\Models\Agency;
use App\Modules\Agencies\Models\Depot;
use App\Modules\Identity\Models\User;
use App\Modules\Organizations\Models\Organization;
use App\Modules\Organizations\Models\OrganizationUser;
use App\Modules\Planning\Models\TourRouteEstimate;
use App\Modules\Tours\Models\Tour;
use Illuminate\Support\Facades\Http;

/**
 * Compléments de {@see TomTomTours} pour l'API de planification : matrices simulées,
 * appels authentifiés, estimés rangés à la main. **Aucun appel réel à TomTom.**
 */
final class TomTomPlanning
{
    /**
     * Matrice de points posés sur une ligne : durée = écart × 100 s, plus 10 s pour un
     * trajet « vers l'arrière » (vers le dépôt). L'asymétrie rend l'optimum unique.
     *
     * @param  list<int>  $positions  position de chaque point, dépôt en tête
     * @return list<list<int>>
     */
    public static function line(array $positions): array
    {
        return array_map(static fn (int $from): array => array_map(
            static fn (int $to): int => abs($to - $from) * 100 + ($to < $from ? 10 : 0),
            $positions,
        ), $positions);
    }

    /** @param  list<list<int>>  $durations */
    public static function fakeMatrix(array $durations, string $cacheControl = 'max-age=3600'): void
    {
        Http::fake(['api.tomtom.com/routing/matrix/2*' => Http::response(TomTomTours::matrix($durations), 200, ['Cache-Control' => $cacheControl])]);
    }

    /** L'administrateur de l'organisation de test, avec l'en-tête d'organisation. */
    public static function admin(mixed $test, Organization $organization): mixed
    {
        return $test->actingAs(authUser(), 'sanctum')->withHeaders(['X-Organization-Id' => $organization->id]);
    }

    /** Un membre de l'organisation sans aucune permission. */
    public static function powerless(mixed $test, Organization $organization): mixed
    {
        /** @var User $user */
        $user = OrganizationUser::factory()->forOrganization($organization)->create(['is_owner' => false])->user;

        return $test->actingAs($user, 'sanctum')->withHeaders(['X-Organization-Id' => $organization->id]);
    }

    /** Une adresse rattachée à l'organisation (la politique d'adresse en dépend). */
    public static function address(Organization $organization, array $attributes = []): Address
    {
        $depot = Depot::factory()->create(['agency_id' => Agency::factory()->create(['organization_id' => $organization->id])->id]);
        $address = Address::factory()->create([
            'address_number' => '12', 'route' => 'Rue des Oliviers', 'address_line_1' => '12 rue des Oliviers',
            'postal_code' => '75001', 'city' => 'Paris', 'country' => 'FR', ...$attributes,
        ]);
        EntityAddress::create([
            'organization_id' => $organization->id, 'address_id' => $address->id,
            'entity_type' => 'depot', 'entity_id' => $depot->id, 'is_default' => false,
        ]);

        return $address;
    }

    /**
     * Un estimé rangé tel que le calcul l'écrit, sans passer par TomTom.
     *
     * @param  array<string, mixed>  $attributes
     */
    public static function estimate(Tour $tour, array $attributes = []): TourRouteEstimate
    {
        return TourRouteEstimate::create([
            'organization_id' => $tour->organization_id, 'tour_id' => $tour->id, 'inputs_hash' => str_repeat('0', 64),
            'provider' => 'tomtom', 'complete' => true, 'summary' => ['distanceMeters' => 1000], 'stops' => [], 'breaks' => [],
            'endpoints' => ['start' => null, 'end' => null], 'alerts' => [], 'geometry' => [],
            'computed_at' => now(), 'expires_at' => now()->addHour(), 'stale_at' => null, ...$attributes,
        ]);
    }
}
