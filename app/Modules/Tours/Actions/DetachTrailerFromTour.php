<?php

declare(strict_types=1);

namespace App\Modules\Tours\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Fleet\Models\Trailer;
use App\Modules\Planning\Estimates\RouteEstimateInvalidator;
use App\Modules\Resources\Exceptions\NotEligible;
use App\Modules\Resources\Services\Eligibility;
use App\Modules\Resources\Support\TourHolders;
use App\Modules\Tours\Enums\TourStatus;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Models\TourTrailer;
use App\Modules\Tours\Services\TourResourceLocks;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Détèle une remorque d'une tournée encore modifiable, sauf si elle portait
 * une aptitude qu'une prestation de la tournée exige (422 sur `trailerId`).
 */
final readonly class DetachTrailerFromTour
{
    public function __construct(
        private WriteAuditLog $audit,
        private Eligibility $eligibility,
    ) {}

    public function execute(Tour $tour, Trailer $trailer, AuditContext $context): void
    {
        DB::transaction(function () use ($tour, $trailer, $context): void {
            $tour = Tour::whereKey($tour->id)->lockForUpdate()->firstOrFail();

            if (in_array($tour->status, [TourStatus::COMPLETED, TourStatus::CANCELLED], true)) {
                throw ValidationException::withMessages([
                    'trailerId' => ['Cette tournée est clôturée : son ensemble roulant ne change plus.'],
                ]);
            }

            $link = TourTrailer::where('tour_id', $tour->id)->where('trailer_id', $trailer->id)->firstOrFail();

            // Jugée sans la remorque, avant de l'ôter.
            NotEligible::unless($this->eligibility->forTour($tour, TourHolders::of($tour)->withoutTrailer($trailer->id)), 'trailerId');

            $position = $link->position;
            $link->delete();

            RouteEstimateInvalidator::tours([$tour->id]);

            $this->audit->execute(
                $context->organizationId,
                $context->user,
                'tour.trailer_detached',
                $tour,
                ['trailerId' => $trailer->id, 'position' => $position],
                null,
                null,
                $context->ipAddress,
            );
        }, TourResourceLocks::DEADLOCK_ATTEMPTS);
    }
}
