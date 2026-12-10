<?php

use App\Modules\Audit\Models\AuditLog;
use App\Modules\Fleet\Models\Trailer;
use App\Modules\Fleet\Models\Vehicle;
use App\Modules\Organizations\Models\OrganizationUser;
use App\Modules\Resources\Models\ResourceCost;

beforeEach(function (): void {
    $this->seed();
    $this->user = authUser();
    $this->organization = authOrganization();
    $this->headers = ['X-Organization-Id' => $this->organization->id];
    $this->vehicle = Vehicle::factory()->forOrganization($this->organization)->create();
    $this->url = "/api/v1/resources/vehicle/{$this->vehicle->id}/costs";
});

function postCost(object $test, array $body, ?string $url = null)
{
    return $test->actingAs($test->user, 'sanctum')->withHeaders($test->headers)->postJson($url ?? $test->url, $body);
}

function perKm(array $extra = []): array
{
    return array_merge(['costType' => 'per_km', 'amount' => 0.85], $extra);
}

it('sets a per-km cost on a vehicle in the organization currency', function (): void {
    postCost($this, perKm())->assertCreated()
        ->assertJsonPath('data.costType', 'per_km')
        ->assertJsonPath('data.amount', '0.8500')
        ->assertJsonPath('data.currencyCode', $this->organization->currency_code);

    $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)->getJson($this->url)
        ->assertOk()->assertJsonCount(1, 'data');
    expect(ResourceCost::first()->resource_type)->toBe('vehicle');
    expect(AuditLog::where('action', 'resource.cost_set')->count())->toBe(1);
});

it('refuses an overlapping cost of the same type but accepts another type on the same dates', function (): void {
    postCost($this, perKm(['validFrom' => '2026-01-01', 'validTo' => '2026-06-30']))->assertCreated();

    postCost($this, perKm(['validFrom' => '2026-06-30']))
        ->assertUnprocessable()->assertJsonValidationErrors('validFrom');
    postCost($this, ['costType' => 'per_day', 'amount' => 120, 'validFrom' => '2026-01-01', 'validTo' => '2026-06-30'])
        ->assertCreated();
    postCost($this, perKm(['validFrom' => '2026-07-01']))->assertCreated();
});

it('refuses another currency with the exact message', function (): void {
    $other = $this->organization->currency_code === 'USD' ? 'CHF' : 'USD';

    postCost($this, perKm(['currencyCode' => $other]))
        ->assertUnprocessable()
        ->assertJsonPath('errors.currencyCode.0', "Les coûts se saisissent en {$this->organization->currency_code}.");
    postCost($this, perKm(['currencyCode' => $this->organization->currency_code]))->assertCreated();
});

it('refuses a negative amount and accepts zero', function (): void {
    postCost($this, perKm(['amount' => -1]))->assertUnprocessable()->assertJsonValidationErrors('amount');
    postCost($this, perKm(['amount' => 0]))->assertCreated()->assertJsonPath('data.amount', '0.0000');
});

it('updates amount and period but refuses a costType change', function (): void {
    $id = postCost($this, perKm())->json('data.id');
    $patch = fn (array $body) => $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)
        ->patchJson("/api/v1/resource-costs/{$id}", $body);

    $patch(['amount' => 1.2, 'validFrom' => '2026-03-01'])->assertOk()
        ->assertJsonPath('data.amount', '1.2000')->assertJsonPath('data.validFrom', '2026-03-01');
    $patch(['costType' => 'per_day'])->assertUnprocessable()->assertJsonValidationErrors('costType');
    $patch(['cost_type' => 'per_day'])->assertUnprocessable()->assertJsonValidationErrors('costType');
    expect(ResourceCost::find($id)->cost_type)->toBe('per_km');
    expect(AuditLog::where('action', 'resource.cost_updated')->count())->toBe(1);
});

it('refuses an update that overlaps another cost of the same type', function (): void {
    postCost($this, perKm(['validTo' => '2026-06-30']))->assertCreated();
    $id = postCost($this, perKm(['validFrom' => '2026-07-01']))->json('data.id');

    $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)
        ->patchJson("/api/v1/resource-costs/{$id}", ['validFrom' => '2026-06-01'])
        ->assertUnprocessable()->assertJsonValidationErrors('validFrom');
});

it('deletes a cost for good and audits it', function (): void {
    $id = postCost($this, perKm())->json('data.id');

    $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)
        ->deleteJson("/api/v1/resource-costs/{$id}")->assertNoContent();

    expect(ResourceCost::count())->toBe(0);
    $log = AuditLog::where('action', 'resource.cost_removed')->firstOrFail();
    expect($log->old_values['cost_type'])->toBe('per_km');
});

it('answers 404 for a resource of another organization or an unknown type', function (): void {
    $foreign = Trailer::factory()->create();

    postCost($this, perKm(), "/api/v1/resources/trailer/{$foreign->id}/costs")->assertNotFound();
    $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)
        ->getJson("/api/v1/resources/trailer/{$foreign->id}/costs")->assertNotFound();
    postCost($this, perKm(), "/api/v1/resources/spaceship/{$this->vehicle->id}/costs")->assertNotFound();
});

it('requires costs and resource view permissions to read, and costs.manage to write', function (): void {
    $count = 0;
    $make = function (array $codes) use (&$count) {
        $m = OrganizationUser::factory()->forOrganization($this->organization)->create(['is_owner' => false]);
        $role = organizationRole($this->organization, 'r_'.++$count);
        givePermissions($role, $codes);
        giveRoles($this->organization->id, $m->user_id, [$role]);

        return $m->user;
    };
    $get = fn ($u) => $this->actingAs($u, 'sanctum')->withHeaders($this->headers)->getJson($this->url);
    $post = fn ($u) => $this->actingAs($u, 'sanctum')->withHeaders($this->headers)->postJson($this->url, perKm());

    $get($make(['resources.costs.view']))->assertForbidden();
    $get($make(['vehicles.view']))->assertForbidden();
    $get($make(['resources.costs.view', 'vehicles.view']))->assertOk();
    $post($make(['resources.costs.view', 'vehicles.view']))->assertForbidden();
    $post($make(['resources.costs.manage']))->assertForbidden();
    $post($make(['resources.costs.manage', 'vehicles.view']))->assertCreated();
});
