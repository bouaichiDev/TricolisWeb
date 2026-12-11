<?php

declare(strict_types=1);

namespace App\Modules\Tours\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Drivers\Models\Driver;
use App\Modules\Resources\Exceptions\NotEligible;
use App\Modules\Resources\Services\Eligibility;
use App\Modules\Resources\Support\TourHolders;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Models\TourCrewMember;
use App\Modules\Tours\Services\TourCrewRules;
use App\Modules\Tours\Services\TourResourceLocks;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;

/**
 * Retire une personne de l'équipage d'une tournée encore modifiable, sauf si
 * elle portait une aptitude qu'une prestation exige (422 sur `driverId`).
 */
final readonly class RemoveTourCrewMember
{
    public function __construct(
        private WriteAuditLog $audit,
        private TourCrewRules $rules,
        private Eligibility $eligibility,
    ) {}

    public function execute(Tour $tour, Driver $person, AuditContext $context): void
    {
        DB::transaction(function () use ($tour, $person, $context): void {
            $tour = Tour::whereKey($tour->id)->lockForUpdate()->firstOrFail();
            $this->rules->assertOpen($tour, 'driverId');

            $link = TourCrewMember::where('tour_id', $tour->id)->where('driver_id', $person->id)->firstOrFail();
            NotEligible::unless($this->eligibility->forTour($tour, TourHolders::of($tour)->withoutCrewMember($person->id)), 'driverId');
            $before = $this->rules->snapshot($tour);
            $link->delete();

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
        }, TourResourceLocks::DEADLOCK_ATTEMPTS);
    }
}
