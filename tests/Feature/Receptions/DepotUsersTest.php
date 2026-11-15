<?php

use App\Modules\Agencies\Models\Agency;
use App\Modules\Agencies\Models\Depot;
use App\Modules\Identity\Models\Role;
use App\Modules\Identity\Models\User;
use App\Modules\Organizations\Models\Organization;
use App\Modules\Organizations\Models\OrganizationUser;
use App\Modules\Receptions\Services\DepotAccess;
use Database\Seeders\RoleSeeder;

/**
 * Agents de dépôt : rattachés au back-office à un ou plusieurs dépôts, qui
 * bornent ce qu'ils voient. Le rôle `DEPOT_AGENT` ne gère rien d'autre.
 */
beforeEach(function (): void {
    $this->seed();
    $this->org = authOrganization();
    $agency = Agency::factory()->create(['organization_id' => $this->org->id]);
    $this->north = Depot::factory()->forAgency($agency)->create();
    $this->south = Depot::factory()->forAgency($agency)->create();
    $this->admin = fn () => $this->actingAs(authUser())->withHeaders(['X-Organization-Id' => $this->org->id]);
    $this->agent = User::factory()->create();
    $this->membership = OrganizationUser::create(['organization_id' => $this->org->id, 'user_id' => $this->agent->id, 'status' => 'active']);
    $this->membership->roles()->attach(Role::where('organization_id', $this->org->id)->where('code', RoleSeeder::DEPOT_AGENT_CODE)->value('id'), ['id' => (string) str()->ulid()]);
});

it('donne au rôle agent de dépôt la consultation, le constat, le rangement, les palettes, les codes et emplacements, la préparation et l’application, rien d’autre', function (): void {
    $codes = Role::where('organization_id', $this->org->id)->where('code', RoleSeeder::DEPOT_AGENT_CODE)->firstOrFail()->permissions()->pluck('code')->sort()->values()->all();

    expect($codes)->toBe(['depot_pickups.handover', 'depot_transfers.manage', 'inventory.count', 'mobile.depot.access', 'package_barcodes.manage', 'packages.store', 'pallets.manage', 'receptions.check', 'receptions.view', 'stock_locations.create', 'stock_locations.update', 'stock_locations.view', 'tours.prepare', 'tours.receive_returns']);
});

it('rattache un agent à deux dépôts et le borne à eux', function (): void {
    foreach ([$this->north, $this->south] as $depot) {
        ($this->admin)()->postJson("/api/v1/depots/{$depot->id}/users", ['organizationUserId' => $this->membership->id])->assertCreated();
    }

    expect(app(DepotAccess::class)->depotIdsFor($this->agent, $this->org->id))->toEqualCanonicalizing([$this->north->id, $this->south->id])
        ->and(app(DepotAccess::class)->depotIdsFor(authUser(), $this->org->id))->toContain($this->north->id, $this->south->id);

    ($this->admin)()->getJson("/api/v1/depots/{$this->north->id}/users")->assertOk()->assertJsonCount(1, 'data');
});

it('refuse un doublon, un membre d’une autre organisation, et qui n’a pas le droit', function (string $case): void {
    if ($case === 'doublon') {
        ($this->admin)()->postJson("/api/v1/depots/{$this->north->id}/users", ['organizationUserId' => $this->membership->id])->assertCreated();
    }

    $response = match ($case) {
        'doublon' => ($this->admin)()->postJson("/api/v1/depots/{$this->north->id}/users", ['organizationUserId' => $this->membership->id]),
        'autre organisation' => ($this->admin)()->postJson("/api/v1/depots/{$this->north->id}/users", [
            'organizationUserId' => OrganizationUser::create(['organization_id' => Organization::factory()->create()->id, 'user_id' => User::factory()->create()->id, 'status' => 'active'])->id,
        ]),
        'sans droit' => $this->actingAs($this->agent)->withHeaders(['X-Organization-Id' => $this->org->id])
            ->postJson("/api/v1/depots/{$this->north->id}/users", ['organizationUserId' => $this->membership->id]),
    };

    $case === 'sans droit' ? $response->assertForbidden() : $response->assertUnprocessable()->assertJsonValidationErrors('organizationUserId');
})->with(['doublon', 'autre organisation', 'sans droit']);

it('retire un rattachement', function (): void {
    $id = ($this->admin)()->postJson("/api/v1/depots/{$this->north->id}/users", ['organizationUserId' => $this->membership->id])->json('data.id');

    ($this->admin)()->deleteJson("/api/v1/depots/{$this->north->id}/users/{$id}")->assertNoContent();

    expect(app(DepotAccess::class)->depotIdsFor($this->agent, $this->org->id))->toBe([]);
});
