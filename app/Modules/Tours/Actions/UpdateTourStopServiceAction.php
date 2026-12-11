<?php

declare(strict_types=1);

namespace App\Modules\Tours\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Resources\Exceptions\NotEligible;
use App\Modules\Resources\Services\Eligibility;
use App\Modules\Tours\DTOs\UpdateTourStopServiceData;
use App\Modules\Tours\Exceptions\TourResourceStillInUse;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Models\TourStopService;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;

/**
 * Modifie un service planifié.
 *
 * Passer `isActiveAssignment` à `false` est une **désactivation** : elle est
 * auditée sous `tour_stop_service.deactivated`, parce qu'elle décrit un
 * changement de plan et non une correction de saisie.
 *
 * Désactiver le dernier service actif d'un arrêt est refusé : la cardinalité
 * `1..*` laisserait un arrêt sans aucun service à rendre.
 *
 * Réactiver une affectation (`false` → `true`) exige que la tournée réunisse
 * les aptitudes de la prestation : 422 sur `isActiveAssignment`.
 */
final readonly class UpdateTourStopServiceAction
{
    public function __construct(
        private WriteAuditLog $audit,
        private RecalculateTourTotals $totals,
        private Eligibility $eligibility,
    ) {}

    public function execute(TourStopService $service, UpdateTourStopServiceData $data, AuditContext $context): TourStopService
    {
        $attributes = $data->attributes->all();

        if ($attributes === []) {
            return $service;
        }

        $this->assertKeepsOneActiveService($service, $attributes);

        $updated = DB::transaction(function () use ($service, $attributes, $context): TourStopService {
            $this->assertEligibleOnReactivation($service, $attributes);

            $before = $service->only(array_keys($attributes));
            $service->update($attributes);
            $after = $service->fresh()->only(array_keys($attributes));

            if ($before !== $after) {
                $deactivated = ($before['is_active_assignment'] ?? null) === true
                    && ($after['is_active_assignment'] ?? null) === false;

                $this->audit->execute(
                    $context->organizationId,
                    $context->user,
                    $deactivated ? 'tour_stop_service.deactivated' : 'tour_stop_service.updated',
                    $service,
                    $before,
                    $after,
                    null,
                    $context->ipAddress,
                );
            }

            return $service->fresh();
        });

        $this->totals->forStopService($updated);

        return $updated;
    }

    /**
     * Tournée verrouillée, puis la ligne : une affectation inactive qui
     * redevient active est jugée comme une nouvelle affectation.
     *
     * @param  array<string, mixed>  $attributes
     */
    private function assertEligibleOnReactivation(TourStopService $service, array $attributes): void
    {
        // `1`, `"1"` ou `true` : la règle `boolean` les admet tous.
        if (! filter_var($attributes['is_active_assignment'] ?? false, FILTER_VALIDATE_BOOLEAN)) {
            return;
        }

        $tour = Tour::whereKey($service->tourStop->tour_id)->lockForUpdate()->firstOrFail();
        $line = TourStopService::whereKey($service->id)->lockForUpdate()->firstOrFail();

        if ($line->is_active_assignment === false) {
            NotEligible::unless($this->eligibility->forService($line->orderService, $tour), 'isActiveAssignment');
        }
    }

    /**
     * @param  array<string, mixed>  $attributes
     */
    private function assertKeepsOneActiveService(TourStopService $service, array $attributes): void
    {
        $becomesInactive = array_key_exists('is_active_assignment', $attributes)
            && $attributes['is_active_assignment'] === false
            && $service->is_active_assignment === true;

        if ($becomesInactive && $service->tourStop?->activeServiceCount() === 1) {
            throw TourResourceStillInUse::lastActiveService();
        }
    }
}
