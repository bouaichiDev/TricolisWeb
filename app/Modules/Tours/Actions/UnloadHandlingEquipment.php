<?php

declare(strict_types=1);

namespace App\Modules\Tours\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Planning\Estimates\RouteEstimateInvalidator;
use App\Modules\Resources\Exceptions\NotEligible;
use App\Modules\Resources\Models\HandlingEquipment;
use App\Modules\Resources\Services\Eligibility;
use App\Modules\Resources\Support\TourHolders;
use App\Modules\Tours\Enums\TourStatus;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Models\TourHandlingEquipment;
use App\Modules\Tours\Services\TourResourceLocks;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Débarque un engin d'une tournée encore modifiable (même ordre de verrous que
 * l'embarquement), sauf s'il portait une aptitude exigée (422 sur `handlingEquipmentId`).
 */
final readonly class UnloadHandlingEquipment
{
    public function __construct(
        private WriteAuditLog $audit,
        private Eligibility $eligibility,
    ) {}

    public function execute(Tour $tour, HandlingEquipment $equipment, AuditContext $context): void
    {
        DB::transaction(function () use ($tour, $equipment, $context): void {
            HandlingEquipment::whereKey($equipment->id)->lockForUpdate()->firstOrFail();
            $tour = Tour::whereKey($tour->id)->lockForUpdate()->firstOrFail();

            if (in_array($tour->status, [TourStatus::COMPLETED, TourStatus::CANCELLED], true)) {
                throw ValidationException::withMessages([
                    'handlingEquipmentId' => ['Cette tournée est clôturée : ses engins ne changent plus.'],
                ]);
            }

            $link = TourHandlingEquipment::where('tour_id', $tour->id)
                ->where('handling_equipment_id', $equipment->id)->firstOrFail();
            NotEligible::unless($this->eligibility->forTour($tour, TourHolders::of($tour)->withoutEquipment($equipment->id)), 'handlingEquipmentId');
            $link->delete();

            RouteEstimateInvalidator::tours([$tour->id]);

            $this->audit->execute(
                $context->organizationId,
                $context->user,
                'tour.handling_equipment_unloaded',
                $tour,
                ['handlingEquipmentId' => $equipment->id],
                null,
                null,
                $context->ipAddress,
            );
        }, TourResourceLocks::DEADLOCK_ATTEMPTS);
    }
}
