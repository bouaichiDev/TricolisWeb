<?php

declare(strict_types=1);

namespace App\Modules\Tours\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Fleet\Models\Trailer;
use App\Modules\Planning\Estimates\RouteEstimateInvalidator;
use App\Modules\Resources\Enums\ResourceType;
use App\Modules\Tours\Enums\TourStatus;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Models\TourTrailer;
use App\Modules\Tours\Services\TourResourceAvailability;
use App\Modules\Tours\Services\TourResourceLocks;
use App\Modules\Tours\Services\TourScopeGuard;
use App\Modules\Tours\Services\TrailerCoupling;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Attelle une remorque à une tournée, à la prochaine position libre.
 *
 * Toutes les règles de l'ensemble roulant sont vérifiées ici, remorque puis
 * tournée verrouillées : deux attelages simultanés ne dépassent pas deux
 * remorques, et une remorque n'est pas attelée à deux tournées qui se
 * chevauchent. La remorque doit être disponible sur la fenêtre de la tournée.
 */
final readonly class AttachTrailerToTour
{
    private const int MAX_TRAILERS = 2;

    public function __construct(
        private WriteAuditLog $audit,
        private TourScopeGuard $guard,
        private TourResourceLocks $locks,
        private TourResourceAvailability $availability,
        private TrailerCoupling $coupling,
    ) {}

    public function execute(Tour $tour, string $trailerId, AuditContext $context): TourTrailer
    {
        return DB::transaction(function () use ($tour, $trailerId, $context): TourTrailer {
            // Remorque d'abord, tournée ensuite : l'ordre global des verrous.
            $this->locks->trailer($trailerId);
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

            $this->availability->assert($tour, ResourceType::Trailer, $trailer, 'trailerId');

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
        }, TourResourceLocks::DEADLOCK_ATTEMPTS);
    }

    private function checkCoupling(Tour $tour, Trailer $trailer): void
    {
        $vehicle = $tour->vehicle;

        if ($vehicle === null) {
            $this->fail('Affectez d’abord un véhicule à la tournée.');
        }

        if (! $this->coupling->compatible($vehicle, $trailer)) {
            $this->fail(TrailerCoupling::INCOMPATIBLE);
        }
    }

    private function fail(string $message): never
    {
        throw ValidationException::withMessages(['trailerId' => [$message]]);
    }
}
