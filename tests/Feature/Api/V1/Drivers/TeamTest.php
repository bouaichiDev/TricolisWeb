<?php

use App\Modules\Drivers\Models\Driver;
use App\Modules\Drivers\Models\Team;
use App\Modules\Organizations\Models\Organization;
use Illuminate\Support\Facades\DB;

beforeEach(function (): void {
    $this->seed();
    $this->user = authUser();
    $this->organization = authOrganization();
    $this->headers = ['X-Organization-Id' => $this->organization->id];
    $this->lead = Driver::factory()->forOrganization($this->organization)->withoutProvider()->create();
    $this->helper = Driver::factory()->forOrganization($this->organization)->withoutProvider()->helper()->create();
    $this->payload = fn (array $o = []): array => array_merge([
        'code' => 'EQ-1',
        'name' => 'Équipe matin',
        'status' => 'active',
        'members' => [
            ['driverId' => $this->lead->id, 'role' => 'lead'],
            ['driverId' => $this->helper->id, 'role' => 'member'],
        ],
    ], $o);
    $this->post = fn (array $o = []) => $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)
        ->postJson('/api/v1/teams', ($this->payload)($o));
});

describe('teams', function (): void {
    it('creates a team with a lead and a helper', function (): void {
        $response = ($this->post)()->assertCreated()
            ->assertJsonPath('data.code', 'EQ-1')
            ->assertJsonCount(2, 'data.members')
            ->assertJsonPath('data.members.0.role', 'lead')
            ->assertJsonPath('data.members.0.driverId', $this->lead->id)
            ->assertJsonPath('data.members.1.kind', 'helper');

        $this->assertDatabaseCount('team_members', 2);
        $this->assertDatabaseHas('audit_logs', ['action' => 'team.created']);
        $this->assertDatabaseHas('audit_logs', ['action' => 'team.members_synced']);
        $this->getJson('/api/v1/teams/'.$response->json('data.id'))->assertOk()->assertJsonCount(2, 'data.members');
    });

    it('rejects two leads', function (): void {
        ($this->post)(['members' => [
            ['driverId' => $this->lead->id, 'role' => 'lead'],
            ['driverId' => Driver::factory()->forOrganization($this->organization)->withoutProvider()->create()->id, 'role' => 'lead'],
        ]])->assertUnprocessable()->assertJsonPath('errors.members.0', 'Une équipe ne peut avoir qu’un seul responsable.');
    });

    it('rejects a helper as lead', function (): void {
        ($this->post)(['members' => [['driverId' => $this->helper->id, 'role' => 'lead']]])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['members'])
            ->assertJsonPath('errors.members.0', 'Le responsable d’équipe doit être un chauffeur.');
    });

    it('rejects the same person twice', function (): void {
        ($this->post)(['members' => [
            ['driverId' => $this->lead->id, 'role' => 'member'],
            ['driverId' => $this->lead->id, 'role' => 'member'],
        ]])->assertUnprocessable()->assertJsonPath('errors.members.0', 'Une personne ne peut figurer qu’une fois dans l’équipe.');
    });

    it('rejects a member of another organization', function (): void {
        $other = Driver::factory()->forOrganization(Organization::factory()->create())->withoutProvider()->create();

        ($this->post)(['members' => [['driverId' => $other->id, 'role' => 'member']]])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['members.0.driverId']);
    });

    it('replaces members on update and keeps them when absent', function (): void {
        $id = ($this->post)()->json('data.id');
        $client = $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers);

        $client->patchJson("/api/v1/teams/{$id}", ['name' => 'Renommée'])
            ->assertOk()->assertJsonPath('data.name', 'Renommée')->assertJsonCount(2, 'data.members');

        $client->patchJson("/api/v1/teams/{$id}", ['members' => [['driverId' => $this->lead->id, 'role' => 'member']]])
            ->assertOk()->assertJsonCount(1, 'data.members')->assertJsonPath('data.members.0.role', 'member');
        $this->assertDatabaseHas('audit_logs', ['action' => 'team.updated']);
    });

    it('refuses to delete a driver who belongs to a team', function (): void {
        ($this->post)();

        $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)
            ->deleteJson("/api/v1/drivers/{$this->lead->id}")
            ->assertStatus(409)
            ->assertJsonPath('message', 'Cette personne fait partie de l’équipe EQ-1.');
    });

    it('deletes a team and its memberships', function (): void {
        $id = ($this->post)()->json('data.id');

        $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)
            ->deleteJson("/api/v1/teams/{$id}")->assertNoContent();

        $this->assertDatabaseCount('team_members', 0);
        $this->assertDatabaseHas('audit_logs', ['action' => 'team.deleted']);
    });

    it('lists only the teams of the active organization', function (): void {
        ($this->post)();
        Team::factory()->forOrganization(Organization::factory()->create())->create();

        $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)
            ->getJson('/api/v1/teams')->assertOk()->assertJsonCount(1, 'data');
    });

    it('accepts a team without lead', function (): void {
        ($this->post)(['members' => [['driverId' => $this->helper->id, 'role' => 'member']]])
            ->assertCreated()->assertJsonCount(1, 'data.members');
    });

    it('audits old and new members when synced', function (): void {
        $id = ($this->post)()->json('data.id');
        $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)
            ->patchJson("/api/v1/teams/{$id}", ['members' => [['driverId' => $this->helper->id, 'role' => 'member']]])->assertOk();

        $log = DB::table('audit_logs')->where('action', 'team.members_synced')->orderByDesc('id')->first();
        $old = json_decode($log->old_values, true)['members'];
        $new = json_decode($log->new_values, true)['members'];
        expect($old)->toEqualCanonicalizing([
            ['driverId' => $this->lead->id, 'role' => 'lead'],
            ['driverId' => $this->helper->id, 'role' => 'member'],
        ])->and($new)->toEqual([['driverId' => $this->helper->id, 'role' => 'member']]);
    });

    it('hides the teams of another organization', function (): void {
        $other = Team::factory()->forOrganization(Organization::factory()->create())->create();
        $client = $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers);

        $client->getJson("/api/v1/teams/{$other->id}")->assertNotFound();
        $client->patchJson("/api/v1/teams/{$other->id}", ['name' => 'X'])->assertNotFound();
        $client->deleteJson("/api/v1/teams/{$other->id}")->assertNotFound();
        $this->assertDatabaseHas('teams', ['id' => $other->id, 'name' => $other->name]);
    });

    it('filters the list by status', function (): void {
        ($this->post)();
        ($this->post)(['code' => 'EQ-2', 'status' => 'inactive', 'members' => []]);

        $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)
            ->getJson('/api/v1/teams?status=inactive')->assertOk()
            ->assertJsonCount(1, 'data')->assertJsonPath('data.0.code', 'EQ-2');
    });
});
