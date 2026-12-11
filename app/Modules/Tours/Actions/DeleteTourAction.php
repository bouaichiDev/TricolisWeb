<?php

declare(strict_types=1);

namespace App\Modules\Tours\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Models\TourCrewMember;
use App\Modules\Tours\Models\TourHandlingEquipment;
use App\Modules\Tours\Models\TourPeriodAssignment;
use App\Modules\Tours\Models\TourReturn;
use App\Modules\Tours\Models\TourStopService;
use App\Modules\Tours\Models\TourTrailer;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Supprime une tournée et tout son agrégat.
 *
 * Les cascades déclarées en base ne suffisent pas. `tour_period_assignments`
 * référence `tour_stop_services` en `RESTRICT` : si MySQL choisissait de
 * supprimer les services avant les affectations, la contrainte bloquerait la
 * suppression sur une erreur SQL brute. L'ordre est donc imposé ici, dans une
 * transaction :
 *
 * ```text
 * affectations → périodes → services → arrêts → équipage, remorques, engins → tournée
 * ```
 *
 * Les liaisons de ressources (`tour_crew_members`, `tour_trailers`, `tour_handling_equipment`) sont aussi en
 * `RESTRICT` sur la tournée. Ce sont des copies sans donnée métier à garder : elles partent avec la tournée, même
 * annulée (où on ne peut plus les retirer une à une). Les instantanés de départ sont en cascade.
 *
 * Les cascades restent déclarées comme filet de sécurité, jamais comme
 * mécanisme nominal.
 *
 * Une tournée qui a un retour au dépôt ne se supprime pas : il porte la chaîne
 * de garde de ses colis (déchargés, confirmés, non retrouvés).
 */
final readonly class DeleteTourAction
{
    public function __construct(private WriteAuditLog $audit) {}

    public function execute(Tour $tour, AuditContext $context): void
    {
        DB::transaction(function () use ($tour, $context): void {
            if (TourReturn::where('tour_id', $tour->id)->exists()) {
                throw ValidationException::withMessages(['tour' => ['Cette tournée a un retour au dépôt enregistré : annulez-la plutôt que de la supprimer.']]);
            }

            $stopIds = $tour->stops()->pluck('id');
            $periodIds = $tour->periods()->pluck('id');
            $serviceIds = TourStopService::whereIn('tour_stop_id', $stopIds)->pluck('id');

            TourPeriodAssignment::whereIn('tour_period_id', $periodIds)
                ->orWhereIn('tour_stop_service_id', $serviceIds)
                ->delete();

            $tour->periods()->delete();
            TourStopService::whereIn('tour_stop_id', $stopIds)->delete();
            $tour->stops()->delete();

            TourCrewMember::where('tour_id', $tour->id)->delete();
            TourTrailer::where('tour_id', $tour->id)->delete();
            TourHandlingEquipment::where('tour_id', $tour->id)->delete();

            $this->audit->execute(
                $context->organizationId,
                $context->user,
                'tour.deleted',
                $tour,
                $tour->only(['tour_number', 'tour_date', 'agency_id', 'status']),
                null,
                null,
                $context->ipAddress,
            );

            $tour->delete();
        });
    }
}
