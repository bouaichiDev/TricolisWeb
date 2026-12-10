<?php

declare(strict_types=1);

namespace App\Modules\Tours\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Planning\Estimates\RouteEstimateInvalidator;
use App\Modules\Resources\Models\HandlingEquipment;
use App\Modules\Tours\Enums\TourStatus;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Models\TourHandlingEquipment;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Embarque un engin de manutention sur une tournée.
 *
 * Ordre des verrous : l'engin puis la tournée, comme le portail fournisseur.
 * Deux embarquements simultanés du même engin sur deux tournées du jour sont
 * ainsi sérialisés, et le second voit le premier.
 */
final readonly class LoadHandlingEquipment
{
    public function __construct(private WriteAuditLog $audit) {}

    public function execute(Tour $tour, string $equipmentId, AuditContext $context): TourHandlingEquipment
    {
        return DB::transaction(function () use ($tour, $equipmentId, $context): TourHandlingEquipment {
            $equipment = HandlingEquipment::inOrganization($context->organizationId)
                ->whereKey($equipmentId)->lockForUpdate()->first();

            if ($equipment === null) {
                $this->fail('Cet engin n’appartient pas à l’organisation active.');
            }

            $tour = Tour::whereKey($tour->id)->lockForUpdate()->firstOrFail();

            if (in_array($tour->status, [TourStatus::COMPLETED, TourStatus::CANCELLED], true)) {
                $this->fail('Cette tournée est clôturée : ses engins ne changent plus.');
            }

            if (TourHandlingEquipment::where('tour_id', $tour->id)->where('handling_equipment_id', $equipment->id)->exists()) {
                $this->fail('Cet engin est déjà embarqué sur cette tournée.');
            }

            $this->checkNotOnAnotherTour($tour, $equipment);

            $link = TourHandlingEquipment::create(['tour_id' => $tour->id, 'handling_equipment_id' => $equipment->id]);

            RouteEstimateInvalidator::tours([$tour->id]);

            $this->audit->execute(
                $context->organizationId,
                $context->user,
                'tour.handling_equipment_loaded',
                $tour,
                null,
                ['handlingEquipmentId' => $equipment->id],
                null,
                $context->ipAddress,
            );

            return $link;
        });
    }

    private function checkNotOnAnotherTour(Tour $tour, HandlingEquipment $equipment): void
    {
        $other = Tour::where('organization_id', $tour->organization_id)
            ->whereDate('tour_date', $tour->tour_date)
            ->where('status', '!=', TourStatus::CANCELLED)
            ->whereKeyNot($tour->id)
            ->whereHas('handlingEquipment', fn ($query) => $query->whereKey($equipment->id))
            ->first();

        if ($other !== null) {
            $this->fail("Cet engin est déjà sur la tournée {$other->tour_number} ce jour-là.");
        }
    }

    private function fail(string $message): never
    {
        throw ValidationException::withMessages(['handlingEquipmentId' => [$message]]);
    }
}
