<?php

use App\Modules\Drivers\Enums\TeamRole;
use App\Modules\Drivers\Models\Team;
use App\Modules\Drivers\Models\TeamMember;
use App\Modules\Statuses\Models\Status;
use App\Modules\Statuses\Models\StatusTransition;
use App\Modules\Statuses\Services\StatusMachine;
use App\Modules\Tours\Enums\TourStatus;
use Illuminate\Database\Events\TransactionBeginning;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Str;
use Tests\Support\AvailabilityFixtures as A;
use Tests\Support\EligibilityFixtures as F;

/**
 * Quand la fenêtre d'une tournée bouge, ou quand elle quitte l'état annulé, toutes ses ressources actuelles
 * (équipage, remorques, engins compris) sont contrôlées à nouveau. Organisation en Europe/Paris, tournées du
 * mardi 2026-12-15.
 */
beforeEach(function (): void {
    $this->seed();
    $this->user = authUser();
    $this->organization = authOrganization();
    $this->api = fn (string $method, string $uri, array $data = []) => $this->actingAs($this->user, 'sanctum')
        ->withHeaders(['X-Organization-Id' => $this->organization->id])->json($method, "/api/v1/{$uri}", $data);
    $this->hours = fn (string $from, string $to, string $day = F::TOUR_DATE): array => ['planned_start_at' => "{$day} {$from}:00", 'planned_end_at' => "{$day} {$to}:00"];
    $this->tour = F::tour($this->organization, ($this->hours)('08:00', '10:00'));
    // Requêtes de la transaction de l'Action jusqu'au verrou de la tournée : toutes verrouillantes, aucune lecture
    // simple qui figerait l'instantané avant les verrous des ressources (REPEATABLE READ).
    $this->beforeTourLock = function (callable $request): array {
        $sql = [];
        $inside = false;
        Event::listen(TransactionBeginning::class, function () use (&$inside): void {
            $inside = true;
        });
        DB::listen(function ($query) use (&$sql, &$inside): void {
            if ($inside) {
                $sql[] = $query->sql;
            }
        });
        $request();
        $tourLock = collect($sql)->search(fn (string $q): bool => str_starts_with($q, 'select * from `tours`') && str_ends_with($q, 'for update'));
        expect($tourLock)->toBeInt();

        return array_slice($sql, 0, $tourLock);
    };
});

it('refuses moving the date when an existing crew member is on leave that day', function (): void {
    $helper = F::person($this->organization, true);
    F::crew($this->tour, $helper);
    $this->tour->update(['planned_start_at' => null, 'planned_end_at' => null]);
    A::unavailable($this->organization, $helper, '2026-12-16 07:00:00', '2026-12-16 09:00:00', 'leave');

    ($this->api)('PATCH', "tours/{$this->tour->id}", ['tourDate' => '2026-12-16'])->assertStatus(422)
        ->assertJsonValidationErrors(['tourDate' => "{$helper->name} n’est pas disponible : Congé (16/12/2026 08:00–10:00)."]);
    expect($this->tour->fresh()->tour_date->toDateString())->toBe(F::TOUR_DATE);
});

it('refuses a new start hour that overlaps another tour holding its existing trailer', function (): void {
    $trailer = F::trailer($this->organization, $this->tour);
    $other = F::tour($this->organization, ($this->hours)('06:00', '07:30'));
    DB::table('tour_trailers')->insert(['id' => (string) Str::ulid(), 'tour_id' => $other->id, 'trailer_id' => $trailer->id, 'position' => 1]);

    ($this->api)('PATCH', "tours/{$this->tour->id}", ['plannedStartAt' => F::TOUR_DATE.' 07:00:00'])->assertStatus(422)
        ->assertJsonValidationErrors(['plannedStartAt' => "{$trailer->registration_number} n’est pas disponible : affecté à la tournée {$other->tour_number} (15/12/2026 07:00–07:30)."]);
    expect($this->tour->fresh()->planned_start_at->format('H:i'))->toBe('08:00');
});

it('puts the error on tourDate when several window fields change at once', function (): void {
    $equipment = F::equipment($this->organization, $this->tour);
    A::unavailable($this->organization, $equipment, '2026-12-15 12:00:00', '2026-12-15 13:00:00', 'maintenance');

    ($this->api)('PATCH', "tours/{$this->tour->id}", ['plannedStartAt' => F::TOUR_DATE.' 12:00:00', 'plannedEndAt' => F::TOUR_DATE.' 15:00:00'])
        ->assertStatus(422)
        ->assertJsonValidationErrors(['tourDate' => "{$equipment->code} n’est pas disponible : Entretien (15/12/2026 13:00–14:00)."])
        ->assertJsonMissingValidationErrors(['plannedStartAt', 'plannedEndAt']);
});

it('refuses reopening a cancelled tour whose driver is now busy, on tourDate', function (): void {
    $driver = F::person($this->organization);
    $this->tour->update(['driver_id' => $driver->id, 'status' => TourStatus::CANCELLED]);
    $other = F::tour($this->organization, ['driver_id' => $driver->id, ...($this->hours)('09:00', '11:00')]);

    ($this->api)('PATCH', "tours/{$this->tour->id}", ['status' => TourStatus::DRAFT->value])->assertStatus(422)
        ->assertJsonValidationErrors(['tourDate' => "{$driver->name} n’est pas disponible : affecté à la tournée {$other->tour_number} (15/12/2026 09:00–10:00)."]);
    expect($this->tour->fresh()->status)->toBe(TourStatus::CANCELLED);
});

it('refuses reopening a cancelled tour through a status transition when its driver is now busy', function (): void {
    $status = fn (string $code): Status => Status::where('source', 'tour')->where('code', $code)->sole();
    StatusTransition::create(['from_status_id' => $status('cancelled')->id, 'to_status_id' => $status('draft')->id, 'is_manual' => true]);
    app(StatusMachine::class)->flush();
    $driver = F::person($this->organization);
    $this->tour->update(['driver_id' => $driver->id, 'status' => TourStatus::CANCELLED]);
    $other = F::tour($this->organization, ['driver_id' => $driver->id, ...($this->hours)('09:00', '11:00')]);

    ($this->api)('POST', "tours/{$this->tour->id}/status", ['status' => 'draft'])->assertStatus(422)
        ->assertJsonValidationErrors(['tourDate' => "{$driver->name} n’est pas disponible : affecté à la tournée {$other->tour_number} (15/12/2026 09:00–10:00)."]);
    expect($this->tour->fresh()->status)->toBe(TourStatus::CANCELLED);

    $other->update(['status' => TourStatus::CANCELLED]);
    ($this->api)('POST', "tours/{$this->tour->id}/status", ['status' => 'draft'])->assertOk();
});

it('reopens a cancelled tour whose resources are free, and ignores other status changes', function (): void {
    $driver = F::person($this->organization);
    $this->tour->update(['driver_id' => $driver->id, 'status' => TourStatus::CANCELLED]);

    ($this->api)('PATCH', "tours/{$this->tour->id}", ['status' => TourStatus::DRAFT->value])->assertOk();

    // Une fois rouverte, un autre changement de statut ne rejuge rien : le chauffeur peut être pris ailleurs.
    F::tour($this->organization, ['driver_id' => $driver->id, ...($this->hours)('09:00', '11:00')]);
    ($this->api)('PATCH', "tours/{$this->tour->id}", ['status' => TourStatus::PLANNED->value])->assertOk();
});

it('takes only locking reads before the tour lock when the window moves', function (): void {
    $this->tour->update(['vehicle_id' => F::vehicle($this->organization)->id]);
    F::crew($this->tour, F::person($this->organization, true));
    F::trailer($this->organization, $this->tour);
    F::equipment($this->organization, $this->tour);

    $before = ($this->beforeTourLock)(fn () => ($this->api)('PATCH', "tours/{$this->tour->id}", ['tourDate' => '2026-12-16'])->assertOk());

    expect($before)->each->toMatch('/(for update|lock in share mode)$/')
        ->and(collect($before)->filter(fn (string $q): bool => str_ends_with($q, 'for update'))->map(fn (string $q): string => explode('`', $q)[3])->values()->all())
        ->toBe(['drivers', 'vehicles', 'trailers', 'handling_equipment']);
});

it('takes only locking reads before the tour lock when a team is assigned', function (): void {
    $team = Team::factory()->forOrganization($this->organization)->create();
    TeamMember::create(['team_id' => $team->id, 'driver_id' => F::person($this->organization)->id, 'role' => TeamRole::Lead]);

    $before = ($this->beforeTourLock)(fn () => ($this->api)('POST', "tours/{$this->tour->id}/assign-team", ['teamId' => $team->id])->assertOk());

    expect($before)->not->toBeEmpty()->each->toMatch('/(for update|lock in share mode)$/');
});
