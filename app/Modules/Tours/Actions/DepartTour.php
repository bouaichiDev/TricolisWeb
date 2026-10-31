<?php

declare(strict_types=1);

namespace App\Modules\Tours\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Orders\Models\OrderServicePackage;
use App\Modules\Tours\DTOs\UpdateTourData;
use App\Modules\Tours\Enums\TourStatus;
use App\Modules\Tours\Models\Tour;
use App\Shared\Support\AuditContext;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Le chauffeur valide son chargement et part : la tournée passe en cours
 * (`UpdateTourAction`, audit `tour.status_changed`), à l'heure du départ sur
 * l'appareil. S'il reste des colis non chargés, le départ doit être déclaré
 * partiel, avec un motif. Audit `tour.departed` (partiel, motif, colis non
 * chargés). Une tournée déjà partie ne réécrit rien.
 */
final readonly class DepartTour
{
    public function __construct(private UpdateTourAction $update, private WriteAuditLog $audit) {}

    public function execute(Tour $tour, string $loaded, bool $partial, ?string $reason, CarbonInterface $departedAt, AuditContext $context): Tour
    {
        return DB::transaction(function () use ($tour, $loaded, $partial, $reason, $departedAt, $context): Tour {
            $locked = Tour::whereKey($tour->getKey())->lockForUpdate()->firstOrFail();
            if ($locked->status === TourStatus::IN_PROGRESS) {
                return $locked;
            }

            $notLoaded = OrderServicePackage::where('status', '!=', $loaded)
                ->whereHas('orderService.tourStopServices', static fn (Builder $planned) => $planned->where('is_active_assignment', true)
                    ->whereHas('tourStop', static fn (Builder $stop) => $stop->where('tour_id', $locked->id)))->count();

            if ($notLoaded > 0 && ! $partial) {
                throw ValidationException::withMessages(['partial' => ["{$notLoaded} colis ne sont pas chargés : déclarez un départ partiel ou terminez le chargement."]]);
            }
            if ($partial && trim((string) $reason) === '') {
                throw ValidationException::withMessages(['reason' => ['Précisez pourquoi vous partez sans tout charger.']]);
            }

            $started = $this->update->execute($locked, UpdateTourData::fromValidated(['status' => TourStatus::IN_PROGRESS->value, 'actualStartAt' => $departedAt]), $context);
            $this->audit->execute($context->organizationId, $context->user, 'tour.departed', $started, null,
                ['partial' => $partial, 'reason' => $partial ? trim((string) $reason) : null, 'notLoaded' => $notLoaded], null, $context->ipAddress);

            return $started;
        });
    }
}
