<?php

declare(strict_types=1);

namespace App\Modules\Tours\Services\Cost;

use App\Modules\Resources\Enums\CostType;
use App\Modules\Resources\Services\TourWindow;
use App\Modules\Tours\Models\Tour;

/**
 * Quantité facturable d’une tournée pour chaque type de coût, ou null quand elle est inconnue :
 * distance 0 (itinéraire non calculé) ou durée introuvable (ni temps de travail, ni heures prévues).
 * Les heures prévues se lisent comme la fenêtre de la tournée ({@see TourWindow}) : une tournée de nuit
 * (fin ≤ début) passe minuit.
 */
final readonly class TourCostQuantities
{
    public const string UNKNOWN_DISTANCE = 'Distance inconnue : calculez l’itinéraire de la tournée.';

    public const string UNKNOWN_DURATION = 'Durée inconnue : renseignez les heures prévues de la tournée.';

    public function __construct(private Tour $tour, private int $stopCount) {}

    public function of(CostType $type): ?string
    {
        return match ($type) {
            CostType::PerDay, CostType::PerTour => '1.0000',
            CostType::PerKm => $this->kilometres(),
            CostType::PerHour => $this->hours(),
            CostType::PerStop => bcadd((string) $this->stopCount, '0', CostMoney::SCALE),
        };
    }

    /** Avertissement à émettre quand la quantité de ce type est inconnue. */
    public static function warningFor(CostType $type): ?string
    {
        return match ($type) {
            CostType::PerKm => self::UNKNOWN_DISTANCE,
            CostType::PerHour => self::UNKNOWN_DURATION,
            default => null,
        };
    }

    private function kilometres(): ?string
    {
        $meters = (int) $this->tour->distance_meters;

        return $meters > 0 ? bcdiv((string) $meters, '1000', CostMoney::SCALE) : null;
    }

    private function hours(): ?string
    {
        $minutes = (int) $this->tour->working_time_minutes;
        if ($minutes > 0) {
            return bcdiv((string) $minutes, '60', CostMoney::SCALE);
        }

        if ($this->tour->planned_start_at === null || $this->tour->planned_end_at === null) {
            return null;
        }
        // La fenêtre de la tournée, avec sa règle de nuit (fin ≤ début : le lendemain), comme la disponibilité.
        [$start, $end] = TourWindow::of($this->tour);
        $seconds = $end->getTimestamp() - $start->getTimestamp();

        return $seconds > 0 ? bcdiv((string) $seconds, '3600', CostMoney::SCALE) : null;
    }
}
