<?php

declare(strict_types=1);

namespace App\Modules\Tours\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Drivers\Enums\TeamRole;
use App\Modules\Drivers\Models\Team;
use App\Modules\Drivers\Models\TeamMember;
use App\Modules\Resources\Enums\ResourceType;
use App\Modules\Resources\Exceptions\NotEligible;
use App\Modules\Resources\Services\Eligibility;
use App\Modules\Resources\Support\TourHolders;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Models\TourCrewMember;
use App\Modules\Tours\Services\TourCrewRules;
use App\Modules\Tours\Services\TourResourceAvailability;
use App\Modules\Tours\Services\TourResourceLocks;
use App\Modules\Tours\Services\TourScopeGuard;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Affecte une équipe à une tournée, en copie : tout ou rien.
 *
 * Le responsable devient chauffeur de la tournée si elle n'en a pas, sinon il
 * rejoint l'équipage avec les autres. Les personnes déjà sur la tournée sont
 * ignorées : réaffecter la même équipe ne change rien. Un responsable qui
 * prendrait le volant sans le permis du véhicule est refusé, comme une
 * personne indisponible sur la fenêtre de la tournée. Les erreurs sont
 * portées par `teamId`, le champ de la requête.
 */
final readonly class AssignTeamToTour
{
    public function __construct(
        private WriteAuditLog $audit,
        private TourScopeGuard $guard,
        private TourCrewRules $rules,
        private Eligibility $eligibility,
        private TourResourceAvailability $availability,
    ) {}

    public function execute(Tour $tour, string $teamId, AuditContext $context): Tour
    {
        return DB::transaction(function () use ($tour, $teamId, $context): Tour {
            // Lectures verrouillantes (partagées) avant les verrous : une lecture
            // simple ouvrirait ici l'instantané, et le contrôle de disponibilité
            // ne verrait pas une affectation validée pendant l'attente d'un verrou.
            // Elles figent aussi la composition de l'équipe jusqu'à la fin.
            $team = Team::inOrganization($context->organizationId)->whereKey($teamId)->sharedLock()->first()
                ?? $this->rules->fail('teamId', 'Équipe introuvable.');

            // Personnes d'abord (ordre des identifiants), tournée ensuite.
            $this->rules->lockPeople(TeamMember::where('team_id', $team->id)->sharedLock()->pluck('driver_id')->all());
            $tour = Tour::whereKey($tour->id)->lockForUpdate()->firstOrFail();
            $this->rules->assertOpen($tour, 'teamId');

            $before = $this->rules->snapshot($tour);
            $driverBefore = $tour->driver_id;

            $members = TeamMember::where('team_id', $team->id)->with('driver')
                ->get()->sortBy(fn (TeamMember $m): int => $m->role === TeamRole::Lead ? 0 : 1);

            foreach ($members as $member) {
                $this->place($tour, $member, $team, $context);
            }

            $this->audit->execute(
                $context->organizationId,
                $context->user,
                'tour.crew_changed',
                $tour,
                ['crew' => $before, 'driverId' => $driverBefore],
                ['crew' => $this->rules->snapshot($tour), 'driverId' => $tour->driver_id, 'teamId' => $team->id],
                null,
                $context->ipAddress,
            );

            return $tour->refresh();
        }, TourResourceLocks::DEADLOCK_ATTEMPTS);
    }

    private function place(Tour $tour, TeamMember $member, Team $team, AuditContext $context): void
    {
        $person = $member->driver;

        if ($tour->driver_id === $person->id || $this->rules->isOnCrew($tour, $person->id)) {
            return;
        }

        $becomesDriver = $member->role === TeamRole::Lead && $tour->driver_id === null;

        try {
            $becomesDriver
                ? $this->guard->driver($person->id, $tour->provider_id, $context->organizationId)
                : $this->guard->crewMember($person->id, $tour->provider_id, $context->organizationId);
        } catch (ValidationException $e) {
            $this->rules->fail('teamId', $e->validator->errors()->first());
        }

        $this->availability->assert($tour, ResourceType::Driver, $person, 'teamId');

        if ($becomesDriver) {
            $holders = TourHolders::of($tour)->withAttributes(['driver_id' => $person->id]);
            NotEligible::unless($this->eligibility->driverLicence($tour, $holders), 'teamId');
            $tour->update(['driver_id' => $person->id]);

            return;
        }

        TourCrewMember::create([
            'tour_id' => $tour->id,
            'driver_id' => $person->id,
            'role' => $person->kind->value,
            'team_id' => $team->id,
        ]);
    }
}
