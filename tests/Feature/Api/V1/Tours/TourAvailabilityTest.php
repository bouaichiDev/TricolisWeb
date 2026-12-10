<?php

use App\Modules\Drivers\Enums\TeamRole;
use App\Modules\Drivers\Models\Team;
use App\Modules\Drivers\Models\TeamMember;
use App\Modules\Fleet\Models\Trailer;
use App\Modules\Tours\Enums\TourStatus;
use Tests\Support\AvailabilityFixtures as A;
use Tests\Support\EligibilityFixtures as F;

/**
 * Une ressource indisponible (congé, panne), hors de ses horaires ou prise par une autre tournée qui chevauche
 * est refusée à l'affectation : 422 sur le champ de la requête, rien n'est écrit. Organisation en Europe/Paris,
 * tournées du mardi 2026-12-15 (sans heures prévues : toute la journée).
 */
beforeEach(function (): void {
    $this->seed();
    $this->user = authUser();
    $this->organization = authOrganization();
    $this->api = fn (string $method, string $uri, array $data = []) => $this->actingAs($this->user, 'sanctum')
        ->withHeaders(['X-Organization-Id' => $this->organization->id])->json($method, "/api/v1/{$uri}", $data);
    $this->vehicle = F::vehicle($this->organization);
    $this->tour = F::tour($this->organization, ['vehicle_id' => $this->vehicle->id]);
    $this->hours = fn (string $from, string $to): array => ['planned_start_at' => F::TOUR_DATE." {$from}:00", 'planned_end_at' => F::TOUR_DATE." {$to}:00"];
});

describe('people', function (): void {
    it('refuses a main driver on leave, with the reason and the local bounds', function (): void {
        $driver = F::person($this->organization);
        A::unavailable($this->organization, $driver, '2026-12-15 08:00:00', '2026-12-15 12:00:00', 'leave');

        ($this->api)('PATCH', "tours/{$this->tour->id}", ['driverId' => $driver->id])->assertStatus(422)
            ->assertJsonValidationErrors(['driverId' => "{$driver->name} n’est pas disponible : Congé (15/12/2026 09:00–13:00)."]);
        expect($this->tour->fresh()->driver_id)->toBeNull();
    });

    it('refuses a main driver already on an overlapping tour, completed included', function (): void {
        $driver = F::person($this->organization);
        $other = F::tour($this->organization, ['driver_id' => $driver->id, 'status' => TourStatus::COMPLETED]);

        ($this->api)('PATCH', "tours/{$this->tour->id}", ['driverId' => $driver->id])->assertStatus(422)
            ->assertJsonValidationErrors(['driverId' => "{$driver->name} n’est pas disponible : affecté à la tournée {$other->tour_number} (15/12/2026 00:00–16/12/2026 00:00)."]);
    });

    it('accepts a person busy the same day on hours that do not overlap', function (): void {
        $this->tour->update(($this->hours)('13:00', '17:00'));
        $helper = F::person($this->organization, true);
        F::crew(F::tour($this->organization, ($this->hours)('08:00', '13:00')), $helper);

        ($this->api)('POST', "tours/{$this->tour->id}/crew", ['driverId' => $helper->id])->assertCreated();
    });

    it('refuses a crew member on leave', function (): void {
        $helper = F::person($this->organization, true);
        A::unavailable($this->organization, $helper, '2026-12-14 23:00:00', '2026-12-15 23:00:00', 'leave');

        ($this->api)('POST', "tours/{$this->tour->id}/crew", ['driverId' => $helper->id])->assertStatus(422)
            ->assertJsonValidationErrors(['driverId' => 'Congé']);
        $this->assertDatabaseMissing('tour_crew_members', ['driver_id' => $helper->id]);
    });

    it('refuses a team whose lead is on leave, on teamId', function (): void {
        $lead = F::person($this->organization);
        A::unavailable($this->organization, $lead, '2026-12-15 08:00:00', '2026-12-15 10:00:00', 'leave');
        $team = Team::factory()->forOrganization($this->organization)->create();
        TeamMember::create(['team_id' => $team->id, 'driver_id' => $lead->id, 'role' => TeamRole::Lead]);

        ($this->api)('POST', "tours/{$this->tour->id}/assign-team", ['teamId' => $team->id])->assertStatus(422)
            ->assertJsonValidationErrors(['teamId' => "{$lead->name} n’est pas disponible : Congé (15/12/2026 09:00–11:00)."]);
        expect($this->tour->fresh()->driver_id)->toBeNull();
    });

    it('refuses creating a tour with a driver on leave', function (): void {
        $driver = F::person($this->organization);
        A::unavailable($this->organization, $driver, '2026-12-15 08:00:00', '2026-12-15 12:00:00', 'leave');

        ($this->api)('POST', 'tours', ['tourDate' => F::TOUR_DATE, 'agencyId' => $this->tour->agency_id, 'driverId' => $driver->id, 'status' => 'draft'])
            ->assertStatus(422)->assertJsonValidationErrors(['driverId' => 'Congé']);
    });
});

describe('vehicles, trailers and equipment', function (): void {
    it('refuses moving the tour to a date where its vehicle is broken down', function (): void {
        A::unavailable($this->organization, $this->vehicle, '2026-12-16 07:00:00', '2026-12-16 15:00:00');

        ($this->api)('PATCH', "tours/{$this->tour->id}", ['tourDate' => '2026-12-16'])->assertStatus(422)
            ->assertJsonValidationErrors(['tourDate' => "{$this->vehicle->registration_number} n’est pas disponible : Panne (16/12/2026 08:00–16:00)."]);
        expect($this->tour->fresh()->tour_date->toDateString())->toBe(F::TOUR_DATE);
    });

    it('puts the error on the changed hour when only the hours move', function (): void {
        A::slot($this->organization, $this->vehicle, 2, '07:00', '17:00');
        $this->tour->update(($this->hours)('08:00', '12:00'));

        ($this->api)('PATCH', "tours/{$this->tour->id}", ['plannedEndAt' => F::TOUR_DATE.' 18:00:00'])->assertStatus(422)
            ->assertJsonValidationErrors(['plannedEndAt' => "{$this->vehicle->registration_number} n’est pas disponible : hors horaires de travail (15/12/2026 17:00–18:00)."]);
    });

    it('refuses a new vehicle outside its working hours', function (): void {
        $this->tour->update(($this->hours)('16:00', '18:00'));
        $vehicle = F::vehicle($this->organization);
        A::slot($this->organization, $vehicle, 2, '07:00', '17:00');

        ($this->api)('PATCH', "tours/{$this->tour->id}", ['vehicleId' => $vehicle->id])->assertStatus(422)
            ->assertJsonValidationErrors(['vehicleId' => 'hors horaires de travail (15/12/2026 17:00–18:00)']);
    });

    it('refuses a trailer already held by an overlapping tour', function (): void {
        $this->tour->update(($this->hours)('10:00', '14:00'));
        $other = F::tour($this->organization, ($this->hours)('08:00', '12:00'));
        $trailer = F::trailer($this->organization, $other);

        ($this->api)('POST', "tours/{$this->tour->id}/trailers", ['trailerId' => $trailer->id])->assertStatus(422)
            ->assertJsonValidationErrors(['trailerId' => "{$trailer->registration_number} n’est pas disponible : affecté à la tournée {$other->tour_number} (15/12/2026 10:00–12:00)."]);
        $this->assertDatabaseMissing('tour_trailers', ['tour_id' => $this->tour->id]);
    });

    it('accepts a trailer held the same day on hours that do not overlap', function (): void {
        $this->tour->update(($this->hours)('12:00', '14:00'));
        $trailer = F::trailer($this->organization, F::tour($this->organization, ($this->hours)('08:00', '12:00')));

        ($this->api)('POST', "tours/{$this->tour->id}/trailers", ['trailerId' => $trailer->id])->assertCreated();
    });

    it('refuses handling equipment in maintenance', function (): void {
        $equipment = F::equipment($this->organization, F::tour($this->organization, ['status' => TourStatus::CANCELLED]));
        A::unavailable($this->organization, $equipment, '2026-12-15 08:00:00', '2026-12-15 09:00:00', 'maintenance');

        ($this->api)('POST', "tours/{$this->tour->id}/handling-equipment", ['handlingEquipmentId' => $equipment->id])->assertStatus(422)
            ->assertJsonValidationErrors(['handlingEquipmentId' => "{$equipment->code} n’est pas disponible : Entretien (15/12/2026 09:00–10:00)."]);
    });
});

describe('non-regression', function (): void {
    it('accepts resources without schedule nor unavailability everywhere', function (): void {
        $driver = F::person($this->organization);
        $helper = F::person($this->organization, true);
        $trailer = Trailer::factory()->forOrganization($this->organization)->create(['coupling_type' => 'pin']);

        ($this->api)('POST', 'tours', ['tourDate' => F::TOUR_DATE, 'agencyId' => $this->tour->agency_id, 'driverId' => F::person($this->organization)->id, 'vehicleId' => F::vehicle($this->organization)->id, 'status' => 'draft'])
            ->assertCreated();
        ($this->api)('PATCH', "tours/{$this->tour->id}", ['driverId' => $driver->id, 'tourDate' => '2026-12-16'])->assertOk();
        ($this->api)('POST', "tours/{$this->tour->id}/crew", ['driverId' => $helper->id])->assertCreated();
        ($this->api)('POST', "tours/{$this->tour->id}/trailers", ['trailerId' => $trailer->id])->assertCreated();
        ($this->api)('PATCH', "tours/{$this->tour->id}", ['plannedStartAt' => '2026-12-16 08:00:00', 'plannedEndAt' => '2026-12-16 12:00:00'])->assertOk();
    });

    it('ignores the tour itself when it moves within its own window', function (): void {
        $driver = F::person($this->organization);
        $this->tour->update(['driver_id' => $driver->id, ...($this->hours)('08:00', '12:00')]);

        ($this->api)('PATCH', "tours/{$this->tour->id}", ['plannedEndAt' => F::TOUR_DATE.' 13:00:00'])->assertOk();
    });
});
