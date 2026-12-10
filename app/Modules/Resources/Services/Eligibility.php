<?php

declare(strict_types=1);

namespace App\Modules\Resources\Services;

use App\Modules\Fleet\Models\Vehicle;
use App\Modules\Orders\Models\Order;
use App\Modules\Orders\Models\OrderService;
use App\Modules\Resources\DTOs\EligibilityResult;
use App\Modules\Resources\Models\Qualification;
use App\Modules\Resources\Models\ResourceQualification;
use App\Modules\Resources\Models\ServiceRequirement;
use App\Modules\Resources\Support\RequirementVerdict;
use App\Modules\Resources\Support\TourHolders;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Models\TourStopService;
use App\Shared\Database\MorphMap;
use Illuminate\Database\Eloquent\Collection;

/**
 * Une prestation peut-elle aller sur cette tournée ? Ses exigences doivent
 * être remplies par la tournée entière : une exigence `person` par le
 * chauffeur ou un équipier, `transport` par le véhicule, une remorque ou un
 * engin, à la date de la tournée.
 *
 * Chaque méthode accepte l'ensemble des porteurs (`TourHolders`) tel qu'il
 * sera **après** la modification : l'Action juge avant d'écrire. Sans lui,
 * la tournée est jugée telle qu'enregistrée.
 *
 * Le nombre de requêtes ne dépend pas du nombre de prestations : exigences,
 * aptitudes, attributions et commandes sont lues en une fois chacune.
 */
final readonly class Eligibility
{
    public function forService(OrderService $orderService, Tour $tour, ?TourHolders $holders = null): EligibilityResult
    {
        return $this->forServices(new Collection([$orderService]), $tour, $holders)[$orderService->id];
    }

    /** Toutes les prestations activement planifiées sur la tournée. */
    public function forTour(Tour $tour, ?TourHolders $holders = null): EligibilityResult
    {
        $ids = TourStopService::query()
            ->join('tour_stops', 'tour_stops.id', '=', 'tour_stop_services.tour_stop_id')
            ->where('tour_stops.tour_id', $tour->id)
            ->where('tour_stop_services.is_active_assignment', true)
            ->orderBy('tour_stops.sequence')->orderBy('tour_stop_services.sequence_within_stop')
            ->pluck('tour_stop_services.order_service_id')->unique()->values();
        $services = OrderService::whereIn('id', $ids)->get()
            ->sortBy(static fn (OrderService $service): int => (int) $ids->search($service->id))->values();

        return EligibilityResult::combine($this->forServices($services, $tour, $holders));
    }

    /**
     * Un verdict par service de commande, indexé par son identifiant.
     *
     * @param  Collection<int, OrderService>  $orderServices
     * @return array<string, EligibilityResult>
     */
    public function forServices(Collection $orderServices, Tour $tour, ?TourHolders $holders = null): array
    {
        $results = [];
        foreach ($orderServices as $orderService) {
            $results[$orderService->id] = EligibilityResult::eligible();
        }

        $requirements = $orderServices->isEmpty() ? collect() : ServiceRequirement::query()
            ->whereIn('service_id', $orderServices->pluck('service_id')->unique()->values())
            ->with('qualification')->get()->groupBy('service_id');

        if ($requirements->isEmpty()) {
            return $results;
        }

        $holders ??= TourHolders::of($tour);
        $grants = $this->grants($holders, $requirements->collapse()->pluck('qualification_id')->unique()->values()->all());
        $numbers = Order::whereIn('id', $orderServices->pluck('order_id')->unique()->values())->pluck('order_number', 'id');

        foreach ($orderServices as $orderService) {
            $missing = [];

            foreach ($requirements->get($orderService->service_id, []) as $requirement) {
                $qualification = $requirement->qualification;
                $held = $grants->get($requirement->qualification_id, collect())
                    ->filter(static fn (ResourceQualification $grant): bool => $holders->holds($qualification->target, $grant));
                $reason = RequirementVerdict::reason($requirement->min_level, $requirement->min_value, $held, $holders->date);

                if ($reason !== null) {
                    $missing[] = ['qualificationCode' => $qualification->code, 'name' => $qualification->name, 'reason' => $reason];
                }
            }

            $number = (string) ($numbers[$orderService->order_id] ?? $orderService->service_number);
            $results[$orderService->id] = EligibilityResult::forService($number, $missing);
        }

        return $results;
    }

    /**
     * Le chauffeur principal a-t-il le permis qu'exige la catégorie du
     * véhicule ? Sans chauffeur, sans véhicule ou sans catégorie : rien à juger.
     */
    public function driverLicence(Tour $tour, ?TourHolders $holders = null): EligibilityResult
    {
        $holders ??= TourHolders::of($tour);

        if ($holders->driverId === null || $holders->vehicleId === null) {
            return EligibilityResult::eligible();
        }

        $category = Vehicle::whereKey($holders->vehicleId)->value('license_category');

        if ($category === null || $category === '') {
            return EligibilityResult::eligible();
        }

        $code = 'license_'.strtolower((string) $category);
        $qualification = Qualification::inOrganization($holders->organizationId)->where('code', $code)->first();
        $grants = $qualification === null ? [] : ResourceQualification::where('qualification_id', $qualification->id)
            ->where('resource_type', MorphMap::DRIVER)->where('resource_id', $holders->driverId)->get();
        $reason = RequirementVerdict::reason(null, null, $grants, $holders->date);

        if ($reason === null) {
            return EligibilityResult::eligible();
        }

        return new EligibilityResult(
            false,
            [['qualificationCode' => $code, 'name' => $qualification->name ?? "Permis {$category}", 'reason' => $reason]],
            ["Le chauffeur n’a pas le permis {$category} exigé par ce véhicule."],
        );
    }

    /**
     * Les attributions de ces aptitudes détenues par l'un des porteurs, par aptitude.
     *
     * @param  list<string>  $qualificationIds
     * @return \Illuminate\Support\Collection<string, Collection<int, ResourceQualification>>
     */
    private function grants(TourHolders $holders, array $qualificationIds): \Illuminate\Support\Collection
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
