<?php

declare(strict_types=1);

namespace App\Modules\Planning\Schedule;

use Carbon\CarbonImmutable;

/**
 * Un arrêt tel que le calcul d'horaire le voit.
 *
 * Fenêtres : celle des services (`requested_from/to`, intersection, heure murale
 * de l'organisation) et celle de l'adresse (`time_window_from/to`, heures du jour
 * d'arrivée). Durée de service : somme des services actifs, `required_time_minutes`
 * sinon `services.default_duration_minutes`.
 */
final readonly class ScheduleStop
{
    /**
     * @param  list<string>  $orderIds  commandes servies ici (précédence)
     */
    public function __construct(
        public string $stopId,
        public int $sequence,
        public string $status,
        public SchedulePoint $point,
        public int $serviceSeconds,
        public ?CarbonImmutable $windowFrom,
        public ?CarbonImmutable $windowTo,
        /** `HH:MM[:SS]`, appliquée au jour d'arrivée. */
        public ?string $addressFrom = null,
        public ?string $addressTo = null,
        /** Charge prise (+) ou déposée (−) ici, en kg et m³ (optimiseur). */
        public float $weightDelta = 0.0,
        public float $volumeDelta = 0.0,
        public array $orderIds = [],
        /** Commandes dont cet arrêt est le chargement (doit précéder leurs livraisons). */
        public array $loadsOrderIds = [],
    ) {}

    /** Arrêt déjà commencé ou fini : sa place ne bouge plus. */
    public function started(): bool
    {
        return ! in_array($this->status, ['pending'], true);
    }

    /**
     * Fenêtre effective pour une arrivée donnée : intersection service ∩ adresse.
     *
     * @return array{0: ?CarbonImmutable, 1: ?CarbonImmutable}
     */
    public function windowOn(CarbonImmutable $arrival): array
    {
        $from = $this->windowFrom;
        $to = $this->windowTo;
        $day = $arrival->toDateString();

        if ($this->addressFrom !== null) {
            $addressFrom = CarbonImmutable::parse($day.' '.$this->addressFrom, $arrival->getTimezone());
            $from = $from === null || $addressFrom->greaterThan($from) ? $addressFrom : $from;
        }

        if ($this->addressTo !== null) {
            $addressTo = CarbonImmutable::parse($day.' '.$this->addressTo, $arrival->getTimezone());
            $to = $to === null || $addressTo->lessThan($to) ? $addressTo : $to;
        }

        return [$from, $to];
    }

    public function hasWindow(): bool
    {
        return $this->windowFrom !== null || $this->windowTo !== null || $this->addressFrom !== null || $this->addressTo !== null;
    }
}
