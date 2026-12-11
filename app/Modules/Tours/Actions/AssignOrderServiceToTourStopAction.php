<?php

declare(strict_types=1);

namespace App\Modules\Tours\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Resources\Exceptions\NotEligible;
use App\Modules\Resources\Services\Eligibility;
use App\Modules\Tours\DTOs\CreateTourStopServiceData;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Models\TourStop;
use App\Modules\Tours\Models\TourStopService;
use App\Modules\Tours\Services\TourScopeGuard;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;

/**
 * Planifie un service de commande sur un arrêt existant.
 *
 * Le service doit venir d'une commande de l'organisation de la tournée. Aucune
 * contrainte n'interdit de planifier deux fois le même `OrderService` : le
 * diagramme pose `OrderService "1" -- "0..*" TourStopService` sans restriction,
 * et l'historique des affectations repose précisément sur cette possibilité.
 *
 * Une affectation active exige que la tournée réunisse les aptitudes de la
 * prestation (422 sur `orderServiceId`).
 */
final readonly class AssignOrderServiceToTourStopAction
{
    public function __construct(
        private TourScopeGuard $guard,
        private WriteAuditLog $audit,
        private RecalculateTourTotals $totals,
        private Eligibility $eligibility,
    ) {}

    public function execute(TourStop $stop, CreateTourStopServiceData $data, AuditContext $context): TourStopService
    {
        $tour = $stop->tour;

        $orderService = $this->guard->orderService($data->orderServiceId, $tour->organization_id);

        $service = DB::transaction(function () use ($stop, $tour, $orderService, $data, $context): TourStopService {
            // Tournée verrouillée avant de lire ses porteurs : un retrait concurrent
            // (remorque, équipier, engin) attend la fin de l'affectation.
            $locked = Tour::whereKey($tour->id)->lockForUpdate()->firstOrFail();

            if ($data->isActiveAssignment) {
                NotEligible::unless($this->eligibility->forService($orderService, $locked), 'orderServiceId');
            }

            $service = TourStopService::create($data->toAttributes($stop->id));

            $this->audit->execute(
                $context->organizationId,
                $context->user,
                'tour_stop_service.created',
                $service,
                null,
                $service->only(['tour_stop_id', 'order_service_id', 'sequence_within_stop', 'is_active_assignment', 'status']),
                null,
                $context->ipAddress,
            );

            return $service;
        });

        $this->totals->execute($tour);

        return $service;
    }
}
