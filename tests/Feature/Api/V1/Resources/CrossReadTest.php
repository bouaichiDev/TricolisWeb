<?php

use App\Modules\Organizations\Models\OrganizationUser;

beforeEach(function (): void {
    $this->seed();
    $this->organization = authOrganization();
    $this->headers = ['X-Organization-Id' => $this->organization->id];
});

/** Un membre qui n'a que `$permission`, et rien d'autre. */
function memberWithOnly(object $test, string $permission): OrganizationUser
{
    $membership = OrganizationUser::factory()->forOrganization($test->organization)->create(['is_owner' => false]);
    $role = organizationRole($test->organization, 'seul_'.str_replace('.', '_', $permission));
    givePermissions($role, [$permission]);
    giveRoles($test->organization->id, $membership->user_id, [$role]);

    return $membership;
}

it('lets who can read the resource or manage qualifications read the units', function (string $permission): void {
    $membership = memberWithOnly($this, $permission);
    $nobody = memberWithOnly($this, 'dashboard.view');

    $this->actingAs($nobody->user, 'sanctum')->withHeaders($this->headers)->getJson('/api/v1/measurement-units')->assertForbidden();
    $this->actingAs($membership->user, 'sanctum')->withHeaders($this->headers)->getJson('/api/v1/measurement-units')->assertOk();
})->with(['qualifications.manage', 'handling_equipment.view']);

it('lets who can update a service read the qualifications', function (): void {
    $nobody = memberWithOnly($this, 'dashboard.view');
    $editor = memberWithOnly($this, 'services.update');

    $this->actingAs($nobody->user, 'sanctum')->withHeaders($this->headers)->getJson('/api/v1/qualifications')->assertForbidden();
    $this->actingAs($editor->user, 'sanctum')->withHeaders($this->headers)->getJson('/api/v1/qualifications')->assertOk();
});
