<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Tours;

use App\Http\Controllers\Api\V1\Concerns\BuildsAuditContext;
use App\Http\Controllers\Api\V1\Concerns\ResolvesTourScope;
use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Tours\AddTourCrewMemberRequest;
use App\Http\Requests\Api\V1\Tours\AssignTeamToTourRequest;
use App\Http\Resources\Api\V1\Tours\TourCrewMemberResource;
use App\Http\Resources\Api\V1\Tours\TourDetailResource;
use App\Modules\Drivers\Models\Driver;
use App\Modules\Tours\Actions\AddTourCrewMember;
use App\Modules\Tours\Actions\AssignTeamToTour;
use App\Modules\Tours\Actions\RemoveTourCrewMember;
use App\Modules\Tours\Models\Tour;
use App\Shared\Http\Responses\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Équipage d'une tournée : personnes ajoutées une à une ou par équipe.
 */
class TourCrewController extends Controller
{
    use BuildsAuditContext;
    use ResolvesTourScope;

    /**
     * Ajouter une personne à l'équipage.
     *
     * Permission requise : `tours.update`. Refusée en 422 si la personne est
     * déjà le chauffeur ou dans l'équipage, si la tournée est clôturée, ou si
     * elle n'est pas disponible sur la fenêtre de la tournée : hors de ses
     * horaires de travail, en indisponibilité (congé, maladie…) ou prise par une
     * autre tournée non annulée (terminées comprises) dont la fenêtre chevauche.
     */
    public function store(AddTourCrewMemberRequest $request, Tour $tour, AddTourCrewMember $action): JsonResponse
    {
        $organizationId = $this->guardTour($tour);
        $this->guardDraftOwner($tour);
        $this->authorize('update', $tour);

        $member = $action->execute($tour, $request->validated('driverId'), $this->auditContext($request, $organizationId));

        return ApiResponse::created(new TourCrewMemberResource($member));
    }

    /**
     * Retirer une personne de l'équipage.
     *
     * Permission requise : `tours.update`. 404 si elle n'en fait pas partie.
     *
     * @response 204
     */
    public function destroy(Request $request, Tour $tour, Driver $driver, RemoveTourCrewMember $action): JsonResponse
    {
        $organizationId = $this->guardTour($tour);
        $this->guardDraftOwner($tour);
        $this->authorize('update', $tour);

        $action->execute($tour, $driver, $this->auditContext($request, $organizationId));

        return ApiResponse::noContent();
    }

    /**
     * Affecter une équipe à la tournée.
     *
     * Permission requise : `tours.update`. Tout ou rien : la première règle
     * violée annule l'ensemble (422 sur `teamId`).
     */
    public function assignTeam(AssignTeamToTourRequest $request, Tour $tour, AssignTeamToTour $action): JsonResponse
    {
        $organizationId = $this->guardTour($tour);
        $this->guardDraftOwner($tour);
        $this->authorize('update', $tour);

        $tour = $action->execute($tour, $request->validated('teamId'), $this->auditContext($request, $organizationId));

        return ApiResponse::ok(new TourDetailResource($tour->load(['driver', 'crewMembers.driver'])));
    }
}
