<?php

declare(strict_types=1);

namespace App\Modules\Planning\TomTom;

use App\Modules\Planning\DTOs\DistanceMatrix;
use Carbon\CarbonInterface;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Sleep;

/**
 * Matrix Routing v2 : la matrice complète entre le dépôt et les arrêts, au moindre coût.
 *
 * - ≤ 100 cellules : synchrone, sans condition ([MXS]) ;
 * - ≤ 200 cellules et tous les points dans un carré de 400 km : synchrone ;
 * - au-delà : asynchrone (soumission, statut, téléchargement), par blocs de
 *   50 × 50 (2 500 cellules). Une matrice carrée N > 5 coûte 5N transactions ([MXB]) :
 *   un seul bloc tant que N ≤ 50, plutôt que des blocs synchrones de 10 × 10 qui coûteraient bien plus.
 */
final readonly class TomTomMatrix
{
    private const int SYNC_CELLS = 100;

    private const int SYNC_REGION_CELLS = 200;

    private const int ASYNC_BLOCK = 50;

    public function __construct(private TomTomClient $client) {}

    /**
     * @param  list<array{0: float, 1: float}>  $points
     * @param  array<string, scalar>  $vehicle
     */
    public function compute(TomTomAccount $account, array $points, ?CarbonInterface $departAt = null, array $vehicle = [], string $scope = ''): DistanceMatrix
    {
        $n = count($points);
        $options = [
            'departAt' => $departAt !== null && $departAt->isFuture() ? $departAt->format('Y-m-d\TH:i:sP') : 'any',
            'traffic' => 'historical',
            'routeType' => 'fastest',
            'travelMode' => in_array($account->travelMode, ['car', 'truck', 'pedestrian'], true) ? $account->travelMode : 'truck',
            ...$vehicle,
        ];
        $key = 'tomtom:matrix:'.$account->organizationId.':'.$scope.':'.hash('sha256', json_encode([$points, $options]));
        $cached = Cache::get($key);

        if ($cached instanceof DistanceMatrix) {
            return $cached;
        }

        $durations = $distances = array_fill(0, $n, array_fill(0, $n, null));
        $ttl = PHP_INT_MAX;
        $transactions = 0;
        $sync = $n * $n <= self::SYNC_CELLS || ($n * $n <= self::SYNC_REGION_CELLS && $this->within400Km($points));
        $block = $sync ? $n : self::ASYNC_BLOCK;

        foreach (array_chunk(range(0, $n - 1), $block) as $origins) {
            foreach (array_chunk(range(0, $n - 1), $block) as $destinations) {
                $body = [
                    'origins' => array_map(fn (int $i): array => $this->point($points[$i]), $origins),
                    'destinations' => array_map(fn (int $i): array => $this->point($points[$i]), $destinations),
                    'options' => $options,
                ];
                [$data, $blockTtl] = $sync ? $this->sync($account, $body) : $this->async($account, $body);
                $ttl = min($ttl, $blockTtl);
                $transactions += $cost = TomTomUsage::matrixTransactions(count($origins), count($destinations));
                TomTomUsage::record($account->organizationId, 'matrix', 'transactions', $cost);

                foreach ($data as $cell) {
                    $from = $origins[(int) ($cell['originIndex'] ?? -1)] ?? null;
                    $to = $destinations[(int) ($cell['destinationIndex'] ?? -1)] ?? null;
                    $summary = $cell['routeSummary'] ?? null;

                    if ($from !== null && $to !== null && is_array($summary) && is_numeric($summary['travelTimeInSeconds'] ?? null)) {
                        $durations[$from][$to] = (int) $summary['travelTimeInSeconds'];
                        $distances[$from][$to] = (int) ($summary['lengthInMeters'] ?? 0);
                    }
                }
            }
        }

        $matrix = new DistanceMatrix($durations, $distances, $ttl === PHP_INT_MAX ? 0 : $ttl, $transactions);

        if ($matrix->ttlSeconds > 0) {
            Cache::put($key, $matrix, $matrix->ttlSeconds);
        }

        return $matrix;
    }

    /**
     * @param  array<mixed>  $body
     * @return array{0: list<array<mixed>>, 1: int}
     */
    private function sync(TomTomAccount $account, array $body): array
    {
        $response = $this->client->post($account, 'matrix', 'routing/matrix/2', $body);

        return [(array) ($response->body['data'] ?? []), $response->ttlSeconds()];
    }

    /**
     * @param  array<mixed>  $body
     * @return array{0: list<array<mixed>>, 1: int}
     */
    private function async(TomTomAccount $account, array $body): array
    {
        $jobId = (string) ($this->client->post($account, 'matrix', 'routing/matrix/2/async', $body)->body['jobId'] ?? '');

        if ($jobId === '') {
            throw TomTomFailure::unavailable('matrice non acceptée');
        }

        for ($poll = 0; $poll < (int) config('services.tomtom.matrix_poll_attempts', 30); $poll++) {
            $state = (string) ($this->client->get($account, 'matrix', 'routing/matrix/2/async/'.$jobId)->body['state'] ?? '');

            if ($state === 'Completed') {
                $result = $this->client->get($account, 'matrix', 'routing/matrix/2/async/'.$jobId.'/result');

                return [(array) ($result->body['data'] ?? []), $result->ttlSeconds()];
            }

            if (in_array($state, ['Failed', 'Rejected', 'Expired'], true)) {
                throw TomTomFailure::unavailable('matrice '.$state);
            }

            Sleep::sleep(max(1, (int) config('services.tomtom.matrix_poll_seconds', 2)));
        }

        throw TomTomFailure::unavailable('matrice trop longue');
    }

    /** @return array{point: array{latitude: float, longitude: float}} */
    private function point(array $point): array
    {
        return ['point' => ['latitude' => $point[0], 'longitude' => $point[1]]];
    }

    /** Tous les points dans un carré de 400 km de côté (≈ 3,6° de latitude). */
    private function within400Km(array $points): bool
    {
        $latitudes = array_column($points, 0);
        $longitudes = array_column($points, 1);
        $latSpanKm = (max($latitudes) - min($latitudes)) * 111.0;
        $lngSpanKm = (max($longitudes) - min($longitudes)) * 111.0 * cos(deg2rad(max(array_map('abs', $latitudes))));

        return $latSpanKm < 400.0 && $lngSpanKm < 400.0;
    }
}
