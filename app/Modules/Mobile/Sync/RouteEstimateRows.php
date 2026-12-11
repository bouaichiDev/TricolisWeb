<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync;

use App\Modules\Planning\Models\TourRouteEstimate;

/**
 * L'horaire estimé servi au chauffeur : `route` par tournée, `estimate` par arrêt.
 *
 * Seuls les estimés **non expirés et non périmés** partent (CGU : cache client
 * borné ; un estimé périmé décrirait un ordre qui n'existe plus). Absent : `null`.
 * Une requête pour toutes les tournées du lot.
 */
final class RouteEstimateRows
{
    /**
     * @param  list<string>  $tourIds
     * @return array<string, TourRouteEstimate> tournée => son estimé valable
     */
    public static function forTours(array $tourIds): array
    {
        if ($tourIds === []) {
            return [];
        }

        return TourRouteEstimate::whereIn('tour_id', $tourIds)
            ->whereNull('stale_at')
            ->where('expires_at', '>', now())
            ->get()
            ->keyBy('tour_id')
            ->all();
    }

    /** @return array<string, mixed>|null */
    public static function route(?TourRouteEstimate $estimate): ?array
    {
        if ($estimate === null) {
            return null;
        }

        $summary = $estimate->summary ?? [];
        $point = static fn (?array $point): ?array => $point === null ? null : [
            'name' => $point['name'] ?? null, 'lat' => $point['lat'] ?? null, 'lng' => $point['lng'] ?? null,
        ];

        return [
            'computedAt' => $estimate->computed_at->toIso8601String(),
            'expiresAt' => $estimate->expires_at->toIso8601String(),
            'provider' => $estimate->provider,
            'distanceMeters' => (int) ($summary['distanceMeters'] ?? 0),
            'drivingSeconds' => (int) ($summary['drivingSeconds'] ?? 0),
            'serviceSeconds' => (int) ($summary['serviceSeconds'] ?? 0),
            'waitingSeconds' => (int) ($summary['waitingSeconds'] ?? 0),
            'breakSeconds' => (int) ($summary['breakSeconds'] ?? 0),
            'totalSeconds' => (int) ($summary['totalSeconds'] ?? 0),
            'endAt' => $summary['endAt'] ?? null,
            'departureAt' => $summary['departureAt'] ?? null,
            'start' => $point($estimate->endpoints['start'] ?? null),
            // Le retour au point d'arrivée : sans lui, « ce qui reste à rouler » oublierait le dernier tronçon.
            'end' => ($end = $estimate->endpoints['end'] ?? null) === null ? null : [
                ...$point($end),
                'legDistanceMeters' => ($end['leg']['known'] ?? false) ? ($end['leg']['distanceMeters'] ?? null) : null,
                'legSeconds' => ($end['leg']['known'] ?? false) ? ($end['leg']['durationSeconds'] ?? null) : null,
            ],
            'geometry' => $estimate->geometry ?? [],
            'complete' => $estimate->complete,
        ];
    }

    /**
     * Estimé par arrêt d'une tournée.
     *
     * @return array<string, array<string, mixed>> arrêt => {arrivalAt, departureAt, legDistanceMeters, legSeconds, waitingSeconds, late}
     */
    public static function stops(?TourRouteEstimate $estimate): array
    {
        $rows = [];

        foreach ($estimate?->stops ?? [] as $stop) {
            $rows[(string) $stop['stopId']] = [
                'arrivalAt' => $stop['arrivalAt'] ?? null,
                'serviceStartAt' => $stop['serviceStartAt'] ?? null,
                'serviceSeconds' => $stop['serviceSeconds'] ?? null,
                'departureAt' => $stop['departureAt'] ?? null,
                'legDistanceMeters' => $stop['leg']['distanceMeters'] ?? null,
                'legSeconds' => $stop['leg']['durationSeconds'] ?? null,
                'waitingSeconds' => $stop['waitingSeconds'] ?? null,
                'late' => (bool) ($stop['late'] ?? false),
            ];
        }

        return $rows;
    }
}
