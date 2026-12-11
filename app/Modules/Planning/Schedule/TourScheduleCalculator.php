<?php

declare(strict_types=1);

namespace App\Modules\Planning\Schedule;

use App\Modules\Planning\DTOs\RouteLeg;

/**
 * Horaire d'une tournée à partir de ses entrées et de ses segments : pur, sans base ni réseau.
 *
 * Pour chaque arrêt : segment depuis le point précédent, arrivée, attente jusqu'à
 * l'ouverture de la fenêtre, pause éventuelle, service, départ. Puis retour au
 * point d'arrivée. Totaux séparés (conduite, service, attente, pauses) et alertes.
 */
final class TourScheduleCalculator
{
    /**
     * @param  list<RouteLeg|null>  $legs  un par paire de nœuds consécutifs ({@see ScheduleInput::nodes()})
     * @param  list<array<string, mixed>>  $alerts  alertes déjà connues (fournisseur)
     * @return array{summary: array<string, mixed>, stops: list<array<string, mixed>>, breaks: list<array<string, mixed>>, start: array<string, mixed>, end: array<string, mixed>, alerts: list<array<string, mixed>>}
     */
    public function calculate(ScheduleInput $input, array $legs, array $alerts = []): array
    {
        $run = new ScheduleRun($input);
        $rows = [];

        if (! $input->start->known() || ! $input->end->known()) {
            $alerts[] = ['code' => 'missing_depot', 'stopId' => null];
        }

        if ($input->departure === null) {
            $alerts[] = ['code' => 'missing_planned_start', 'stopId' => null];
        }

        foreach ($input->stops as $index => $stop) {
            $leg = $run->drive($legs[$index] ?? null);
            $row = $run->serve($stop);

            if (! $stop->point->known()) {
                $alerts[] = ['code' => 'missing_coordinates', 'stopId' => $stop->stopId];
            }

            // Créneaux des services, ou créneau et horaires de l'adresse, sans recouvrement.
            if ($row['windowConflict']) {
                $alerts[] = ['code' => 'incompatible_windows', 'stopId' => $stop->stopId];
            }

            if ($row['late']) {
                $alerts[] = ['code' => 'late', 'stopId' => $stop->stopId, 'latenessSeconds' => $row['latenessSeconds']];
            }

            $rows[] = [
                'stopId' => $stop->stopId,
                'sequence' => $stop->sequence,
                'name' => $stop->point->name,
                'lat' => $stop->point->latitude,
                'lng' => $stop->point->longitude,
                'leg' => $leg,
                ...$row,
            ];
        }

        $endLeg = $input->stops === [] ? null : $run->drive($legs[count($input->stops)] ?? null);
        $endAt = $run->clock;

        if ($endAt !== null && $input->plannedEnd !== null && $endAt->greaterThan($input->plannedEnd)) {
            $alerts[] = ['code' => 'ends_after_planned_end', 'stopId' => null, 'overSeconds' => (int) $input->plannedEnd->diffInSeconds($endAt)];
        }

        foreach (['weightKg', 'volumeM3'] as $dimension) {
            $load = $input->load[$dimension] ?? null;
            $capacity = $input->capacity[$dimension] ?? null;

            // Comparée en bcmath : la capacité est une chaîne à 4 décimales ({@see \App\Modules\Tours\Services\TourCapacity}).
            if ($load !== null && $capacity !== null && bccomp(number_format((float) $load, 4, '.', ''), $capacity, 4) > 0) {
                $alerts[] = ['code' => 'capacity_exceeded', 'stopId' => null, 'dimension' => $dimension, 'load' => $load, 'capacity' => $capacity];
            }
        }

        $days = $run->dayOffset($endAt);

        return [
            'summary' => [
                'departureAt' => $input->departure?->toIso8601String(),
                'endAt' => $endAt?->toIso8601String(),
                'distanceMeters' => $run->distance,
                'drivingSeconds' => $run->driving,
                'serviceSeconds' => $run->service,
                'waitingSeconds' => $run->waiting,
                'breakSeconds' => $run->breakSeconds,
                'totalSeconds' => $run->totalSeconds(),
                'trafficDelaySeconds' => $run->trafficDelay,
                'complete' => $run->durationsKnown && $run->timesKnown && $input->stops !== [],
                'multiDay' => $days !== null && $days > 0,
                'days' => $days === null ? null : $days + 1,
                'stopCount' => count($input->stops),
            ],
            'stops' => $rows,
            'breaks' => $run->breaks,
            'start' => [...$input->start->toArray(), 'departureAt' => $input->departure?->toIso8601String()],
            'end' => [...$input->end->toArray(), 'arrivalAt' => $endAt?->toIso8601String(), 'leg' => $endLeg],
            'alerts' => array_values($alerts),
        ];
    }
}
