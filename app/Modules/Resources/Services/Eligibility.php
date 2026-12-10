<?php

declare(strict_types=1);

namespace App\Modules\Resources\Services;

use App\Modules\Fleet\Models\Vehicle;
use App\Modules\Orders\Models\OrderService;
use App\Modules\Resources\DTOs\EligibilityResult;
use App\Modules\Resources\Models\Qualification;
use App\Modules\Resources\Models\ResourceQualification;
use App\Modules\Resources\Models\ServiceRequirement;
use App\Modules\Resources\Support\EligibilityQueries;
use App\Modules\Resources\Support\RequirementVerdict;
use App\Modules\Resources\Support\TourHolders;
use App\Modules\Tours\Models\Tour;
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
 * aptitudes et attributions sont lues en une fois chacune.
 */
final readonly class Eligibility
{
    public function forService(OrderService $orderService, Tour $tour, ?TourHolders $holders = null): EligibilityResult
    {
        return $this->forServices(new Collection([$orderService]), $tour, $holders)[$orderService->id];
    }

    /** Les prestations encore à rendre sur la tournée ; les prestations terminées n'exigent plus rien. */
    public function forTour(Tour $tour, ?TourHolders $holders = null): EligibilityResult
    {
        return EligibilityResult::combine($this->forServices(EligibilityQueries::pendingServices($tour), $tour, $holders));
    }

    /**
     * Un verdict par service de commande, indexé par son identifiant.
     *
     * @param  Collection<int, OrderService>  $orderServices
     * @return array<string, EligibilityResult>
     */
    public function forServices(Collection $orderServices, Tour $tour, ?TourHolders $holders = null): array
    {
        $items = [];
        foreach ($orderServices as $orderService) {
            $items[$orderService->id] = [$orderService->service_id, (string) $orderService->service_number];
        }

        return $this->judge($items, $tour, $holders);
    }

    /**
     * Une prestation du catalogue pas encore posée sur une commande, nommée
     * par `$label` : le chargement que le planificateur s'apprête à créer.
     */
    public function forCatalogService(string $serviceId, string $label, Tour $tour): EligibilityResult
    {
        return $this->judge(['catalog' => [$serviceId, $label]], $tour, null)['catalog'];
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
     * Juge chaque prestation (identifiant du catalogue, numéro affiché) face
     * aux porteurs de la tournée.
     *
     * @param  array<string, array{0: string, 1: string}>  $items
     * @return array<string, EligibilityResult>
     */
    private function judge(array $items, Tour $tour, ?TourHolders $holders): array
    {
        $results = array_map(static fn (): EligibilityResult => EligibilityResult::eligible(), $items);
        $serviceIds = array_values(array_unique(array_column($items, 0)));

        $requirements = $serviceIds === [] ? collect() : ServiceRequirement::query()
            ->whereIn('service_id', $serviceIds)->with('qualification')->get()->groupBy('service_id');

        if ($requirements->isEmpty()) {
            return $results;
        }

        $holders ??= TourHolders::of($tour);
        $grants = EligibilityQueries::grants($holders, $requirements->collapse()->pluck('qualification_id')->unique()->values()->all());

        foreach ($items as $key => [$serviceId, $number]) {
            $missing = [];

            foreach ($requirements->get($serviceId, []) as $requirement) {
                $qualification = $requirement->qualification;
                $held = $grants->get($requirement->qualification_id, collect())
                    ->filter(static fn (ResourceQualification $grant): bool => $holders->holds($qualification->target, $grant));
                $reason = RequirementVerdict::reason($requirement->min_level, $requirement->min_value, $held, $holders->date);

                if ($reason !== null) {
                    $missing[] = ['qualificationCode' => $qualification->code, 'name' => $qualification->name, 'reason' => $reason];
                }
            }

            $results[$key] = EligibilityResult::forService($number, $missing);
        }

        return $results;
    }
}
