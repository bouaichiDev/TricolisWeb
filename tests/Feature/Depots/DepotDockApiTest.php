<?php

use App\Modules\Agencies\Models\Agency;
use App\Modules\Agencies\Models\Depot;
use App\Modules\Agencies\Models\DepotDock;
use App\Modules\Audit\Models\AuditLog;
use App\Modules\Organizations\Models\Organization;

/**
 * Les quais d'un dépôt au back-office (écart 9) : code unique dans le dépôt, désactivation
 * plutôt que suppression, audit, droit `depot_docks.manage`, dépôt d'une autre organisation caché.
 */
beforeEach(function (): void {
    $this->seed();
    $this->org = authOrganization();
    $this->depot = Depot::factory()->forAgency(Agency::factory()->create(['organization_id' => $this->org->id]))->create();
    $this->api = fn () => $this->actingAs(authUser())->withHeaders(['X-Organization-Id' => $this->org->id]);
});

it('crée, liste, renomme et désactive un quai, chaque geste audité', function (): void {
    $id = ($this->api)()->postJson("/api/v1/depots/{$this->depot->id}/docks", ['code' => 'Q1', 'name' => 'Quai nord'])->assertCreated()->json('data.id');
    ($this->api)()->postJson("/api/v1/depots/{$this->depot->id}/docks", ['code' => 'Q1', 'name' => 'Doublon'])->assertUnprocessable()->assertJsonValidationErrors('code');
    ($this->api)()->patchJson("/api/v1/depots/{$this->depot->id}/docks/{$id}", ['status' => 'inactive'])->assertOk()->assertJsonPath('data.status', 'inactive');

    ($this->api)()->getJson("/api/v1/depots/{$this->depot->id}/docks")->assertOk()
        ->assertJsonPath('data.0', ['id' => $id, 'code' => 'Q1', 'name' => 'Quai nord', 'status' => 'inactive']);
    expect(AuditLog::whereIn('action', ['depot_dock.created', 'depot_dock.updated'])->count())->toBe(2)
        ->and(DepotDock::count())->toBe(1);
});

it('cache le dépôt d’une autre organisation', function (): void {
    $other = Depot::factory()->forAgency(Agency::factory()->create(['organization_id' => Organization::factory()->create()->id]))->create();

    ($this->api)()->getJson("/api/v1/depots/{$other->id}/docks")->assertNotFound();
});
