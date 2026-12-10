<?php

declare(strict_types=1);

namespace App\Modules\Resources\Support;

use App\Modules\Orders\Models\OrderService;
use App\Modules\Resources\Models\ResourceQualification;
use App\Modules\Tours\Models\Tour;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Support\Collection as BaseCollection;

/** Les lectures du contrôle d'éligibilité, chacune en une requête. */
final class EligibilityQueries
{
    /** Statut d'une ligne planifiée dont la prestation est rendue (référentiel `tour_stop_service`). */
    public const string DONE_LINE = 'done';

    /**
     * Les services encore à rendre sur la tournée : affectation active, ligne
     * pas encore effectuée, prestation sans issue posée ni soldée. Un service
     * terminé n'exige plus rien de la tournée. Dans l'ordre de passage.
     *
     * @return Collection<int, OrderService>
     */
    public static function pendingServices(Tour $tour): Collection
    {
        return OrderService::query()
            ->select('order_services.*')
            ->join('tour_stop_services', 'tour_stop_services.order_service_id', '=', 'order_services.id')
            ->join('tour_stops', 'tour_stops.id', '=', 'tour_stop_services.tour_stop_id')
            ->where('tour_stops.tour_id', $tour->id)
            ->where('tour_stop_services.is_active_assignment', true)
            ->where('tour_stop_services.status', '!=', self::DONE_LINE)
            ->whereNotIn('order_services.status', self::finishedStatuses())
            ->orderBy('tour_stops.sequence')->orderBy('tour_stop_services.sequence_within_stop')
            ->get()
            ->unique('id')
            ->values();
    }

    /**
     * Statuts d'une prestation terminée : issue posée par le chauffeur, ou
     * soldée (annulée, facturée). Mêmes listes que les flux dépôt et mobile.
     *
     * @return list<string>
     */
    public static function finishedStatuses(): array
    {
        return array_values(array_unique([
            ...(array) config('mobile.driver.service_final'),
            ...(array) config('mobile.driver.completion.settled_services'),
            'cancelled',
        ]));
    }

    /**
     * Les attributions de ces aptitudes détenues par l'un des porteurs, par aptitude.
     *
     * @param  list<string>  $qualificationIds
     * @return BaseCollection<string, Collection<int, ResourceQualification>>
     */
    public static function grants(TourHolders $holders, array $qualificationIds): BaseCollection
    {
        $all = $holders->all();

        if ($all === []) {
            return collect();
        }

        return ResourceQualification::inOrganization($holders->organizationId)
            ->whereIn('qualification_id', $qualificationIds)
            ->where(static function ($query) use ($all): void {
                foreach ($all as $type => $ids) {
                    $query->orWhere(static fn ($held) => $held->where('resource_type', $type)->whereIn('resource_id', $ids));
                }
            })
            ->get()
            ->groupBy('qualification_id');
    }
}
