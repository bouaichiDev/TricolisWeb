<?php

declare(strict_types=1);

namespace App\Modules\Planning\Services;

use App\Modules\Orders\Models\OrderService;
use App\Modules\Resources\Services\Eligibility;
use App\Modules\Tours\Models\Tour;
use Illuminate\Database\Eloquent\Collection;

/**
 * Écarte d'une planification les services dont la tournée ne réunit pas les
 * aptitudes exigées par leur prestation (hayon, habilitation…).
 *
 * Le refus suit la règle du planificateur : un code (`missing_qualification`)
 * que l'interface traduit, et ce qui manque (`missing` : code de l'aptitude,
 * nom, motif). Les autres services passent ; le plan n'échoue pas.
 */
final readonly class RequirementScreening
{
    /** Motif rendu quand la tournée ne réunit pas les aptitudes exigées. */
    public const string REASON = 'missing_qualification';

    public function __construct(private Eligibility $eligibility) {}

    /**
     * @param  list<OrderService>  $eligible
     * @param  list<array<string, mixed>>  $rejected
     * @return array{0: list<OrderService>, 1: list<array<string, mixed>>}
     */
    public function screen(Tour $tour, array $eligible, array $rejected): array
    {
        if ($eligible === []) {
            return [$eligible, $rejected];
        }

        // Une seule évaluation pour toute la fournée : requêtes en nombre fixe.
        $verdicts = $this->eligibility->forServices(new Collection($eligible), $tour);
        $kept = [];

        foreach ($eligible as $service) {
            $verdict = $verdicts[$service->id];

            if ($verdict->ok) {
                $kept[] = $service;

                continue;
            }

            $rejected[] = ['orderServiceId' => $service->id, 'reason' => self::REASON, 'missing' => $verdict->missing];
        }

        return [$kept, $rejected];
    }
}
