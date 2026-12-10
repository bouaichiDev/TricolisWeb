<?php

declare(strict_types=1);

namespace App\Modules\Tours\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Fleet\Models\Trailer;
use App\Modules\Planning\Estimates\RouteEstimateInvalidator;
use App\Modules\Tours\Enums\TourStatus;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Models\TourTrailer;
use App\Modules\Tours\Services\TourScopeGuard;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Attelle une remorque à une tournée, à la prochaine position libre.
 *
 * Toutes les règles de l'ensemble roulant sont vérifiées ici, tournée
 * verrouillée : deux attelages simultanés ne dépassent pas deux remorques.
 */
final readonly class AttachTrailerToTour
{
    private const int MAX_TRAILERS = 2;

    public function __construct(
        private WriteAuditLog $audit,
        private TourScopeGuard $guard,
    ) {}

    public function execute(Tour $tour, string $trailerId, AuditContext $context): TourTrailer
    {
        return DB::transaction(function () use ($tour, $trailerId, $context): TourTrailer {
            $tour = Tour::whereKey($tour->id)->lockForUpdate()->firstOrFail();

            if (in_array($tour->status, [TourStatus::COMPLETED, TourStatus::CANCELLED], true)) {
                $this->fail('Cette tournée est clôturée : son ensemble roulant ne change plus.');
            }

            $trailer = $this->guard->trailer($trailerId, $tour->provider_id, $context->organizationId);
            $this->checkCoupling($tour, $trailer);

            if (TourTrailer::where('tour_id', $tour->id)->where('trailer_id', $trailer->id)->exists()) {
                $this->fail('Cette remorque est déjà attelée à cette tournée.');
            }

            $positions = TourTrailer::where('tour_id', $tour->id)->pluck('position')->all();

            if (count($positions) >= self::MAX_TRAILERS) {
                $this->fail('Un ensemble roulant compte au plus deux remorques.');
            }

            $this->checkNotOnAnotherTour($tour, $trailer);

            $position = in_array(1, $positions, true) ? 2 : 1;
            $link = TourTrailer::create([
                'tour_id' => $tour->id,
                'trailer_id' => $trailer->id,
                'position' => $position,
            ]);

            RouteEstimateInvalidator::tours([$tour->id]);

            $this->audit->execute(
                $context->organizationId,
                $context->user,
                'tour.trailer_attached',
                $tour,
                null,
                ['trailerId' => $trailer->id, 'position' => $position],
                null,
                $context->ipAddress,
            );

            return $link;
        });
    }

    private function checkCoupling(Tour $tour, Trailer $trailer): void
    {
        $vehicle = $tour->vehicle;

        if ($vehicle === null) {
            $this->fail('Affectez d’abord un véhicule à la tournée.');
        }

        if ($vehicle->coupling_type === null || $vehicle->coupling_type !== $trailer->coupling_type) {
            $this->fail('Cette remorque ne peut pas être tractée par ce véhicule.');
        }
    }

    private function checkNotOnAnotherTour(Tour $tour, Trailer $trailer): void
    {
        $other = Tour::where('organization_id', $tour->organization_id)
            ->whereDate('tour_date', $tour->tour_date)
            ->where('status', '!=', TourStatus::CANCELLED)
            ->whereKeyNot($tour->id)
            ->whereHas('trailers', fn ($query) => $query->whereKey($trailer->id))
            ->first();

        if ($other !== null) {
            $this->fail("Cette remorque est déjà attelée à la tournée {$other->tour_number}.");
        }
    }

    private function fail(string $message): never
    {
        throw ValidationException::withMessages(['trailerId' => [$message]]);
    }
}
