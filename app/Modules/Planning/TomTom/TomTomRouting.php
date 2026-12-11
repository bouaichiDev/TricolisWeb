<?php

declare(strict_types=1);

namespace App\Modules\Planning\TomTom;

use App\Modules\Planning\DTOs\RouteLeg;
use App\Modules\Planning\DTOs\RouteResult;
use Carbon\CarbonInterface;
use Illuminate\Support\Facades\Cache;

/**
 * Calculate Route : **un seul appel** pour tous les points d'une tournée (≤ 150),
 * dans l'ordre fourni (`computeBestOrder=false` : l'ordre est le nôtre).
 *
 * Trafic (`traffic=true`, `computeTravelTimeFor=all`), départ prévu (`departAt`,
 * seulement s'il est futur : TomTom refuse un départ passé), véhicule commercial
 * et ses dimensions quand le modèle les porte. Le résultat vit en cache le temps
 * permis ({@see TomTomResponse::ttlSeconds()}), sous une clé propre à l'appelant.
 */
final readonly class TomTomRouting
{
    public const int MAX_POINTS = 150;

    public function __construct(private TomTomClient $client) {}

    /**
     * @param  list<array{0: float, 1: float}>  $points
     * @param  array<string, scalar>  $vehicle  paramètres véhicule TomTom
     */
    public function route(TomTomAccount $account, array $points, ?CarbonInterface $departAt = null, array $vehicle = [], string $scope = '', bool $cache = true): RouteResult
    {
        if (count($points) < 2) {
            return RouteResult::empty(TomTomAccounts::PROVIDER);
        }

        if (count($points) > self::MAX_POINTS) {
            throw TomTomFailure::badRequest(400, 'TOO_MANY_WAYPOINTS');
        }

        $path = 'routing/1/calculateRoute/'.implode(':', array_map(
            static fn (array $point): string => sprintf('%.6F,%.6F', $point[0], $point[1]),
            $points,
        )).'/json';

        $query = [
            'traffic' => 'true',
            'travelMode' => $account->travelMode,
            'routeType' => 'fastest',
            'computeBestOrder' => 'false',
            'computeTravelTimeFor' => 'all',
            'routeRepresentation' => 'polyline',
            'vehicleCommercial' => 'true',
            ...$vehicle,
        ];

        if ($departAt !== null && $departAt->isFuture()) {
            $query['departAt'] = $departAt->format('Y-m-d\TH:i:sP');
        }

        $key = 'tomtom:route:'.$account->organizationId.':'.$scope.':'.hash('sha256', $path.json_encode($query));
        $cached = $cache ? Cache::get($key) : null;

        if ($cached instanceof RouteResult) {
            return $cached;
        }

        $response = $this->client->get($account, 'routing', $path, $query);
        $result = $this->parse($response->body, count($points), $response->ttlSeconds());

        if ($cache && $result->ttlSeconds > 0) {
            Cache::put($key, $result, $result->ttlSeconds);
        }

        return $result;
    }

    /** @param array<mixed> $body */
    public function parse(array $body, int $pointCount, int $ttlSeconds): RouteResult
    {
        $legs = data_get($body, 'routes.0.legs');

        if (! is_array($legs) || count($legs) !== $pointCount - 1) {
            throw TomTomFailure::unavailable('réponse incomplète');
        }

        $parsed = [];
        $geometry = [];

        foreach ($legs as $leg) {
            $summary = (array) ($leg['summary'] ?? []);

            if (! is_numeric($summary['lengthInMeters'] ?? null) || ! is_numeric($summary['travelTimeInSeconds'] ?? null)) {
                throw TomTomFailure::unavailable('segment illisible');
            }

            $parsed[] = new RouteLeg(
                distanceMeters: (int) $summary['lengthInMeters'],
                travelSeconds: (int) $summary['travelTimeInSeconds'],
                trafficSeconds: (int) $summary['travelTimeInSeconds'],
                baseSeconds: is_numeric($summary['noTrafficTravelTimeInSeconds'] ?? null) ? (int) $summary['noTrafficTravelTimeInSeconds'] : null,
                trafficDelaySeconds: (int) ($summary['trafficDelayInSeconds'] ?? 0),
            );

            foreach ((array) ($leg['points'] ?? []) as $point) {
                if (is_numeric($point['latitude'] ?? null) && is_numeric($point['longitude'] ?? null)) {
                    $pair = [(float) $point['latitude'], (float) $point['longitude']];

                    // Le dernier point d'un segment est le premier du suivant.
                    if ($geometry === [] || end($geometry) !== $pair) {
                        $geometry[] = $pair;
                    }
                }
            }
        }

        return new RouteResult($parsed, $geometry, TomTomAccounts::PROVIDER, $ttlSeconds);
    }
}
