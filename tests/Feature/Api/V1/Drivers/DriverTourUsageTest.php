<?php

use App\Modules\Drivers\Enums\TeamRole;
use App\Modules\Drivers\Models\Driver;
use App\Modules\Drivers\Models\Team;
use App\Modules\Drivers\Models\TeamMember;
use App\Modules\Tours\Enums\TourStatus;
use App\Modules\Tours\Models\Tour;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/*
 * Une personne engagée dans une tournée ou une équipe : suppression refusée (409) si elle est dans un équipage,
 * passage en aide-chauffeur refusé (422) si elle conduit une tournée ouverte ou mène une équipe.
 */
beforeEach(function (): void {
    $this->seed();
    $this->user = authUser();
    $this->organization = authOrganization();
    $this->headers = ['X-Organization-Id' => $this->organization->id];
    $this->person = fn (): Driver => Driver::factory()->forOrganization($this->organization)->withoutProvider()->create();
    $this->api = fn () => $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers);
    $this->toHelper = fn (Driver $d) => ($this->api)()->patchJson("/api/v1/drivers/{$d->id}", ['kind' => 'helper']);
});

describe('deleting a person', function (): void {
    it('refuses to delete a member of a tour crew', function (): void {
        $person = ($this->person)();
        $tour = Tour::factory()->forOrganization($this->organization)->status(TourStatus::COMPLETED)->create();
        DB::table('tour_crew_members')->insert([
            'id' => (string) Str::ulid(), 'tour_id' => $tour->id, 'driver_id' => $person->id, 'role' => 'driver', 'team_id' => null,
        ]);

        ($this->api)()->deleteJson("/api/v1/drivers/{$person->id}")
            ->assertStatus(409)
            ->assertJsonPath('message', "Cette personne fait partie de l’équipage de la tournée {$tour->tour_number}.");

        $this->assertDatabaseHas('drivers', ['id' => $person->id]);
    });

    it('still deletes a person without crew nor team', function (): void {
        $person = ($this->person)();

        ($this->api)()->deleteJson("/api/v1/drivers/{$person->id}")->assertNoContent();

        $this->assertDatabaseMissing('drivers', ['id' => $person->id]);
    });
});

describe('turning a driver into a helper', function (): void {
    it('refuses the main driver of an open tour', function (string $status): void {
        $person = ($this->person)();
        $tour = Tour::factory()->forOrganization($this->organization)->status(TourStatus::from($status))
            ->create(['driver_id' => $person->id]);

        ($this->toHelper)($person)->assertStatus(422)->assertJsonValidationErrors([
            'kind' => "Cette personne est chauffeur principal de la tournée {$tour->tour_number} : elle ne peut pas devenir aide-chauffeur.",
        ]);

        $this->assertDatabaseHas('drivers', ['id' => $person->id, 'kind' => 'driver']);
    })->with(['draft', 'planned', 'confirmed', 'in_progress']);

    it('accepts the main driver of completed or cancelled tours only', function (): void {
        $person = ($this->person)();
        Tour::factory()->forOrganization($this->organization)->status(TourStatus::COMPLETED)->create(['driver_id' => $person->id]);
        Tour::factory()->forOrganization($this->organization)->status(TourStatus::CANCELLED)->create(['driver_id' => $person->id]);

        ($this->toHelper)($person)->assertOk()->assertJsonPath('data.kind', 'helper');
    });

    it('refuses a team lead', function (): void {
        $person = ($this->person)();
        $team = Team::factory()->forOrganization($this->organization)->create(['code' => 'EQ-9']);
        TeamMember::create(['team_id' => $team->id, 'driver_id' => $person->id, 'role' => TeamRole::Lead]);

        ($this->toHelper)($person)->assertStatus(422)->assertJsonValidationErrors([
            'kind' => 'Cette personne est responsable de l’équipe EQ-9 : elle ne peut pas devenir aide-chauffeur.',
        ]);
    });

    it('accepts a plain team member', function (): void {
        $person = ($this->person)();
        $team = Team::factory()->forOrganization($this->organization)->create();
        TeamMember::create(['team_id' => $team->id, 'driver_id' => $person->id, 'role' => TeamRole::Member]);

        ($this->toHelper)($person)->assertOk()->assertJsonPath('data.kind', 'helper');
    });
});
