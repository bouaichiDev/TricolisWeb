<?php

use App\Modules\Drivers\Enums\TeamRole;
use App\Modules\Drivers\Models\Driver;
use App\Modules\Drivers\Models\Team;
use App\Modules\Drivers\Models\TeamMember;
use App\Modules\Organizations\Models\Organization;
use App\Modules\Tours\Enums\TourStatus;
use App\Modules\Tours\Models\Tour;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

beforeEach(function (): void {
    $this->seed();
    $this->user = authUser();
    $this->organization = authOrganization();
    $this->headers = ['X-Organization-Id' => $this->organization->id];
    $this->person = function (bool $helper = false): Driver {
        $factory = Driver::factory()->forOrganization($this->organization)->withoutProvider();

        return ($helper ? $factory->helper() : $factory)->create();
    };
    $this->tour = fn (array $o = []): Tour => Tour::factory()->forOrganization($this->organization)->create($o);
    $this->add = fn (Tour $tour, string $id) => $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)
        ->postJson("/api/v1/tours/{$tour->id}/crew", ['driverId' => $id]);
    $this->remove = fn (Tour $tour, string $id) => $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)
        ->deleteJson("/api/v1/tours/{$tour->id}/crew/{$id}");
    $this->assign = fn (Tour $tour, string $teamId) => $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)
        ->postJson("/api/v1/tours/{$tour->id}/assign-team", ['teamId' => $teamId]);
    $this->crew = fn (Tour $tour, Driver $d) => DB::table('tour_crew_members')->insert([
        'id' => (string) Str::ulid(), 'tour_id' => $tour->id, 'driver_id' => $d->id, 'role' => $d->kind->value, 'team_id' => null,
    ]);
    $this->team = function (Driver $lead, Driver ...$members): Team {
        $team = Team::factory()->forOrganization($this->organization)->create();
        TeamMember::create(['team_id' => $team->id, 'driver_id' => $lead->id, 'role' => TeamRole::Lead]);
        foreach ($members as $m) {
            TeamMember::create(['team_id' => $team->id, 'driver_id' => $m->id, 'role' => TeamRole::Member]);
        }

        return $team;
    };
});

describe('adding a crew member', function (): void {
    it('adds a helper to the crew with the role of their kind', function (): void {
        $tour = ($this->tour)();
        $helper = ($this->person)(true);

        ($this->add)($tour, $helper->id)->assertCreated()
            ->assertJsonPath('data.driverId', $helper->id)->assertJsonPath('data.role', 'helper')->assertJsonPath('data.name', $helper->name);

        $this->assertDatabaseHas('tour_crew_members', ['tour_id' => $tour->id, 'driver_id' => $helper->id, 'role' => 'helper']);
        $this->assertDatabaseHas('audit_logs', ['action' => 'tour.crew_changed', 'entity_id' => $tour->id]);
    });

    it('refuses the main driver of the tour', function (): void {
        $driver = ($this->person)();
        $tour = ($this->tour)(['driver_id' => $driver->id]);

        ($this->add)($tour, $driver->id)->assertStatus(422)
            ->assertJsonValidationErrors(['driverId' => 'Cette personne est déjà le chauffeur de la tournée.']);
    });

    it('refuses someone who drives another tour the same day', function (): void {
        $driver = ($this->person)();
        $other = ($this->tour)(['driver_id' => $driver->id]);

        ($this->add)(($this->tour)(), $driver->id)->assertStatus(422)
            ->assertJsonValidationErrors(['driverId' => "{$driver->name} est déjà sur la tournée {$other->tour_number} ce jour-là."]);
    });

    it('refuses someone who is crew on another tour the same day', function (): void {
        $helper = ($this->person)(true);
        $other = ($this->tour)();
        ($this->crew)($other, $helper);

        ($this->add)(($this->tour)(), $helper->id)->assertStatus(422)
            ->assertJsonValidationErrors(['driverId' => "{$helper->name} est déjà sur la tournée {$other->tour_number} ce jour-là."]);
    });

    it('accepts someone busy on a cancelled tour or on another day', function (): void {
        $helper = ($this->person)(true);
        ($this->crew)(($this->tour)(['status' => TourStatus::CANCELLED]), $helper);
        ($this->crew)(($this->tour)(['tour_date' => now()->addDay()->toDateString()]), $helper);

        ($this->add)(($this->tour)(), $helper->id)->assertCreated();
    });

    it('refuses a closed tour', function (): void {
        foreach ([TourStatus::COMPLETED, TourStatus::CANCELLED] as $status) {
            ($this->add)(($this->tour)(['status' => $status]), ($this->person)(true)->id)->assertStatus(422)
                ->assertJsonValidationErrors(['driverId' => 'Cette tournée est clôturée : son équipage ne change plus.']);
        }
    });

    it('refuses someone already in the crew', function (): void {
        $tour = ($this->tour)();
        $helper = ($this->person)(true);
        ($this->add)($tour, $helper->id)->assertCreated();

        ($this->add)($tour, $helper->id)->assertStatus(422)->assertJsonValidationErrors('driverId');
    });

    it('refuses a person of another organization', function (): void {
        ($this->add)(($this->tour)(), Driver::factory()->create()->id)->assertStatus(422)->assertJsonValidationErrors('driverId');
    });
});

describe('removing a crew member', function (): void {
    it('removes a member and audits it', function (): void {
        $tour = ($this->tour)();
        $helper = ($this->person)(true);
        ($this->crew)($tour, $helper);

        ($this->remove)($tour, $helper->id)->assertNoContent();

        $this->assertDatabaseMissing('tour_crew_members', ['tour_id' => $tour->id]);
        $this->assertDatabaseHas('audit_logs', ['action' => 'tour.crew_changed', 'entity_id' => $tour->id]);
    });

    it('answers 404 for someone not in the crew', function (): void {
        ($this->remove)(($this->tour)(), ($this->person)(true)->id)->assertNotFound();
    });

    it('refuses a closed tour', function (): void {
        $tour = ($this->tour)(['status' => TourStatus::COMPLETED]);
        $helper = ($this->person)(true);
        ($this->crew)($tour, $helper);

        ($this->remove)($tour, $helper->id)->assertStatus(422)
            ->assertJsonValidationErrors(['driverId' => 'Cette tournée est clôturée : son équipage ne change plus.']);
    });
});

describe('assigning a team', function (): void {
    it('assigns a team: lead becomes driver, helpers join the crew', function (): void {
        $lead = ($this->person)();
        $helper = ($this->person)(true);
        $team = ($this->team)($lead, $helper);
        $tour = ($this->tour)();

        ($this->assign)($tour, $team->id)->assertOk()
            ->assertJsonPath('data.driverId', $lead->id)->assertJsonCount(1, 'data.crew')
            ->assertJsonPath('data.crew.0.driverId', $helper->id)->assertJsonPath('data.crew.0.teamId', $team->id);

        $this->assertDatabaseHas('tour_crew_members', ['tour_id' => $tour->id, 'driver_id' => $helper->id, 'team_id' => $team->id]);
        $this->assertDatabaseHas('audit_logs', ['action' => 'tour.crew_changed', 'entity_id' => $tour->id]);
    });

    it('lets the lead join the crew when the tour already has a driver', function (): void {
        $lead = ($this->person)();
        $team = ($this->team)($lead);
        $driver = ($this->person)();
        $tour = ($this->tour)(['driver_id' => $driver->id]);

        ($this->assign)($tour, $team->id)->assertOk();

        expect($tour->fresh()->driver_id)->toBe($driver->id);
        $this->assertDatabaseHas('tour_crew_members', ['tour_id' => $tour->id, 'driver_id' => $lead->id, 'role' => 'driver']);
    });

    it('keeps the tour crew when the team changes afterwards', function (): void {
        $lead = ($this->person)();
        $helper = ($this->person)(true);
        $team = ($this->team)($lead, $helper);
        $tour = ($this->tour)();
        ($this->assign)($tour, $team->id)->assertOk();

        TeamMember::where('team_id', $team->id)->delete();

        $this->assertDatabaseHas('tour_crew_members', ['tour_id' => $tour->id, 'driver_id' => $helper->id]);
        expect($tour->fresh()->driver_id)->toBe($lead->id);
    });

    it('is all-or-nothing: one busy member cancels everything', function (): void {
        $lead = ($this->person)();
        $busy = ($this->person)(true);
        $free = ($this->person)(true);
        $other = ($this->tour)();
        ($this->crew)($other, $busy);
        $team = ($this->team)($lead, $free, $busy);
        $tour = ($this->tour)();

        ($this->assign)($tour, $team->id)->assertStatus(422)
            ->assertJsonValidationErrors(['teamId' => "{$busy->name} est déjà sur la tournée {$other->tour_number} ce jour-là."]);

        expect($tour->fresh()->driver_id)->toBeNull();
        $this->assertDatabaseMissing('tour_crew_members', ['tour_id' => $tour->id]);
    });

    it('skips people already on the tour when assigning again', function (): void {
        $team = ($this->team)(($this->person)(), ($this->person)(true));
        $tour = ($this->tour)();
        ($this->assign)($tour, $team->id)->assertOk();

        ($this->assign)($tour, $team->id)->assertOk()->assertJsonCount(1, 'data.crew');
    });

    it('refuses a team of another organization', function (): void {
        $team = Team::factory()->forOrganization(Organization::factory()->create())->create();

        ($this->assign)(($this->tour)(), $team->id)->assertStatus(422)
            ->assertJsonValidationErrors(['teamId' => 'Équipe introuvable.']);
    });

    it('refuses a closed tour', function (): void {
        $team = ($this->team)(($this->person)());

        ($this->assign)(($this->tour)(['status' => TourStatus::CANCELLED]), $team->id)->assertStatus(422)
            ->assertJsonValidationErrors(['teamId' => 'Cette tournée est clôturée : son équipage ne change plus.']);
    });
});

describe('main driver of a tour', function (): void {
    it('refuses a main driver who is already crew on that tour', function (): void {
        $tour = ($this->tour)();
        $person = ($this->person)();
        ($this->crew)($tour, $person);

        $this->actingAs($this->user, 'sanctum')->withHeaders($this->headers)
            ->patchJson("/api/v1/tours/{$tour->id}", ['driverId' => $person->id])->assertStatus(422)
            ->assertJsonValidationErrors(['driverId' => 'Cette personne fait déjà partie de l’équipage de la tournée.']);
    });
});
