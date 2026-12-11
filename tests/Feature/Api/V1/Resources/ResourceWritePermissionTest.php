<?php

use App\Modules\Fleet\Models\Trailer;
use App\Modules\Organizations\Models\OrganizationUser;
use App\Modules\Resources\Models\ResourceCapacity;
use App\Modules\Resources\Models\ResourceUnavailability;
use Tests\Support\EligibilityFixtures as F;
use Tests\Support\UnavailabilityFixtures as U;

/*
 * Écrire une capacité, un horaire ou une indisponibilité demande la permission d'écriture ET le droit de voir le
 * type de ressource, comme les coûts : on ne modifie pas ce qu'on ne peut pas lire.
 */
beforeEach(function (): void {
    $this->seed();
    $this->user = authUser();
    $this->organization = authOrganization();
    $this->headers = ['X-Organization-Id' => $this->organization->id];
    $this->vehicle = F::vehicle($this->organization);
    $this->trailer = Trailer::factory()->forOrganization($this->organization)->create();
    $count = 0;
    $this->as = function (array $codes) use (&$count) {
        $m = OrganizationUser::factory()->forOrganization($this->organization)->create(['is_owner' => false]);
        $role = organizationRole($this->organization, 'w_'.++$count);
        givePermissions($role, $codes);
        giveRoles($this->organization->id, $m->user_id, [$role]);

        return $this->actingAs($m->user, 'sanctum')->withHeaders($this->headers);
    };
    $this->unit = fn (): string => $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)
        ->postJson('/api/v1/measurement-units', ['code' => 'rolls', 'name' => 'Rolls', 'symbol' => 'rl', 'dimension' => 'count'])
        ->assertCreated()->json('data.id');
});

it('requires trailers.view on top of resources.capacities.manage to write a trailer capacity', function (): void {
    $url = "/api/v1/resources/trailer/{$this->trailer->id}/capacities";
    $body = ['unitId' => ($this->unit)(), 'value' => 12];

    ($this->as)(['resources.capacities.manage'])->postJson($url, $body)->assertForbidden();
    $id = ($this->as)(['resources.capacities.manage', 'trailers.view'])->postJson($url, $body)->assertCreated()->json('data.id');

    ($this->as)(['resources.capacities.manage'])->patchJson("/api/v1/resource-capacities/{$id}", ['value' => 14])->assertForbidden();
    ($this->as)(['resources.capacities.manage'])->deleteJson("/api/v1/resource-capacities/{$id}")->assertForbidden();
    ($this->as)(['resources.capacities.manage', 'trailers.view'])->deleteJson("/api/v1/resource-capacities/{$id}")->assertNoContent();
    expect(ResourceCapacity::whereKey($id)->exists())->toBeFalse();
});

it('requires vehicles.view on top of resources.availability.manage to replace a work schedule', function (): void {
    $url = "/api/v1/resources/vehicle/{$this->vehicle->id}/work-schedule";

    ($this->as)(['resources.availability.manage'])->putJson($url, ['slots' => []])->assertForbidden();
    ($this->as)(['resources.availability.manage', 'vehicles.view'])->putJson($url, ['slots' => []])->assertOk();
});

it('requires vehicles.view on top of resources.availability.manage to declare, change or cancel an unavailability', function (): void {
    $url = "/api/v1/resources/vehicle/{$this->vehicle->id}/unavailabilities";
    $body = U::body($this->organization, '2026-12-15T10:00:00+01:00', '2026-12-15T18:00:00+01:00');

    ($this->as)(['resources.availability.manage'])->postJson($url, $body)->assertForbidden();
    $id = ($this->as)(['resources.availability.manage', 'vehicles.view'])->postJson($url, $body)->assertCreated()->json('data.id');

    $change = ['endsAt' => '2026-12-15T16:00:00+01:00', 'reasonId' => U::reason($this->organization, 'sick')->id, 'comment' => null];
    ($this->as)(['resources.availability.manage'])->patchJson("/api/v1/resource-unavailabilities/{$id}", $change)->assertForbidden();
    ($this->as)(['resources.availability.manage'])->postJson("/api/v1/resource-unavailabilities/{$id}/cancel")->assertForbidden();
    ($this->as)(['resources.availability.manage', 'vehicles.view'])->postJson("/api/v1/resource-unavailabilities/{$id}/cancel")->assertOk();
    expect(ResourceUnavailability::find($id)->cancelled_at)->not->toBeNull();
});
