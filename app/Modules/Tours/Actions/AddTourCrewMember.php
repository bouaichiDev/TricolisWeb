<?php

declare(strict_types=1);

namespace App\Modules\Tours\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Resources\Enums\ResourceType;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Models\TourCrewMember;
use App\Modules\Tours\Services\TourCrewRules;
use App\Modules\Tours\Services\TourResourceAvailability;
use App\Modules\Tours\Services\TourResourceLocks;
use App\Modules\Tours\Services\TourScopeGuard;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;

/**
 * Ajoute une personne (chauffeur ou aide) à l'équipage d'une tournée, si elle
 * est disponible sur la fenêtre de la tournée.
 */
final readonly class AddTourCrewMember
{
    public function __construct(
        private WriteAuditLog $audit,
        private TourScopeGuard $guard,
        private TourCrewRules $rules,
        private TourResourceAvailability $availability,
    ) {}

    public function execute(Tour $tour, string $driverId, AuditContext $context): TourCrewMember
    {
        return DB::transaction(function () use ($tour, $driverId, $context): TourCrewMember {
            // Personne d'abord, tournée ensuite (même ordre que le portail).
            $this->rules->lockPeople([$driverId]);
            $tour = Tour::whereKey($tour->id)->lockForUpdate()->firstOrFail();
            $this->rules->assertOpen($tour, 'driverId');

            $person = $this->guard->crewMember($driverId, $tour->provider_id, $context->organizationId);

            if ($tour->driver_id === $person->id) {
                $this->rules->fail('driverId', 'Cette personne est déjà le chauffeur de la tournée.');
            }

            if ($this->rules->isOnCrew($tour, $person->id)) {
                $this->rules->fail('driverId', 'Cette personne fait déjà partie de l’équipage de la tournée.');
            }

            $this->availability->assert($tour, ResourceType::Driver, $person, 'driverId');

            $before = $this->rules->snapshot($tour);
            $member = TourCrewMember::create([
                'tour_id' => $tour->id,
                'driver_id' => $person->id,
                'role' => $person->kind->value,
            ]);

            $this->audit->execute(
                $context->organizationId,
                $context->user,
                'tour.crew_changed',
                $tour,
                ['crew' => $before],
                ['crew' => $this->rules->snapshot($tour)],
                null,
                $context->ipAddress,
            );

            return $member->setRelation('driver', $person);
        }, TourResourceLocks::DEADLOCK_ATTEMPTS);
    }
}
