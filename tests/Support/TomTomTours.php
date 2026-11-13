<?php

declare(strict_types=1);

namespace Tests\Support;

use App\Modules\Addresses\Models\Address;
use App\Modules\Addresses\Models\EntityAddress;
use App\Modules\Agencies\Models\Agency;
use App\Modules\Agencies\Models\Depot;
use App\Modules\Orders\Models\Order;
use App\Modules\Orders\Models\OrderService;
use App\Modules\Orders\Models\Service;
use App\Modules\Organizations\Models\Organization;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Models\TourStop;
use App\Modules\Tours\Models\TourStopService;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Sleep;

/**
 * Tournées et réponses TomTom simulées. **Aucun appel réel** : clé factice,
 * `Http::preventStrayRequests()` (exigé par le client en test) et `Sleep::fake()`.
 */
final class TomTomTours
{
    public const string KEY = 'cle-factice-tomtom-0000';

    public const array DEPOT = [48.8566, 2.3522];

    public static function enable(): void
    {
        config([
            'services.tomtom.key' => self::KEY,
            'services.tomtom.retries' => 2,
            'services.tomtom.qps' => ['routing' => 1000, 'matrix' => 1000, 'geocoding' => 1000],
        ]);
        Http::preventStrayRequests();
        Sleep::fake();
    }

    /**
     * @param  list<array<string, mixed>>  $stops  {@see stop()}
     * @param  array<string, mixed>  $attributes
     */
    public static function tour(Organization $organization, array $stops, array $attributes = [], ?array $depot = self::DEPOT): Tour
    {
        $agency = Agency::factory()->create(['organization_id' => $organization->id]);
        $depotModel = Depot::factory()->create(['agency_id' => $agency->id, 'name' => 'Dépôt central']);

        if ($depot !== null) {
            $address = Address::factory()->create(['latitude' => $depot[0], 'longitude' => $depot[1], 'name' => 'Dépôt central']);
            EntityAddress::create([
                'organization_id' => $organization->id, 'address_id' => $address->id,
                'entity_type' => 'depot', 'entity_id' => $depotModel->id, 'is_default' => true,
            ]);
        }

        $tour = Tour::factory()->forAgency($agency)->create([
            'depot_id' => $depotModel->id,
            'status' => 'draft',
            'tour_date' => '2026-11-10',
            'planned_start_at' => '2026-11-10 08:00:00',
            ...$attributes,
        ]);

        foreach ($stops as $index => $stop) {
            self::stop($tour, $index + 1, $stop);
        }

        return $tour;
    }

    /**
     * @param  array{lat?: ?float, lng?: ?float, minutes?: int, from?: ?string, to?: ?string, addressFrom?: ?string, addressTo?: ?string, weight?: float, status?: string, code?: string, order?: Order}  $stop
     */
    public static function stop(Tour $tour, int $sequence, array $stop): TourStop
    {
        $address = Address::factory()->create([
            'name' => 'Client '.$sequence,
            'latitude' => array_key_exists('lat', $stop) ? $stop['lat'] : 48.80 + $sequence / 100,
            'longitude' => array_key_exists('lng', $stop) ? $stop['lng'] : 2.30,
            'time_window_from' => $stop['addressFrom'] ?? null,
            'time_window_to' => $stop['addressTo'] ?? null,
        ]);
        $tourStop = TourStop::factory()->create([
            'tour_id' => $tour->id, 'address_id' => $address->id, 'sequence' => $sequence, 'status' => $stop['status'] ?? 'pending',
        ]);
        $service = Service::factory()->create([
            'organization_id' => $tour->organization_id, 'default_duration_minutes' => 15,
            'code' => $stop['code'] ?? 'LIV-'.$tour->id.'-'.$sequence,
        ]);
        $orderService = OrderService::factory()->create([
            'order_id' => ($stop['order'] ?? Order::factory()->create(['organization_id' => $tour->organization_id]))->id,
            'service_id' => $service->id,
            'address_id' => $address->id,
            'requested_date' => '2026-11-10',
            'required_time_minutes' => $stop['minutes'] ?? 10,
            'requested_from' => $stop['from'] ?? null,
            'requested_to' => $stop['to'] ?? null,
            'weight' => $stop['weight'] ?? 0,
        ]);
        TourStopService::factory()->create([
            'tour_stop_id' => $tourStop->id, 'order_service_id' => $orderService->id, 'sequence_within_stop' => 1,
        ]);

        return $tourStop;
    }

    /**
     * Réponse Calculate Route : un segment par `[mètres, secondes, retard trafic]`.
     *
     * @param  list<array{0: int, 1: int, 2?: int}>  $legs
     * @return array<string, mixed>
     */
    public static function route(array $legs): array
    {
        return ['formatVersion' => '0.0.12', 'routes' => [[
            'summary' => ['lengthInMeters' => array_sum(array_column($legs, 0)), 'travelTimeInSeconds' => array_sum(array_column($legs, 1))],
            'legs' => array_map(static fn (array $leg, int $i): array => [
                'summary' => [
                    'lengthInMeters' => $leg[0], 'travelTimeInSeconds' => $leg[1],
                    'trafficDelayInSeconds' => $leg[2] ?? 0, 'noTrafficTravelTimeInSeconds' => $leg[1] - ($leg[2] ?? 0),
                ],
                'points' => [['latitude' => 48.80 + $i / 100, 'longitude' => 2.30], ['latitude' => 48.81 + $i / 100, 'longitude' => 2.31]],
            ], $legs, array_keys($legs)),
        ]]];
    }

    /** @param  list<array{0: int, 1: int, 2?: int}>  $legs */
    public static function fakeRoute(array $legs, string $cacheControl = 'max-age=3600'): void
    {
        Http::fake(['api.tomtom.com/routing/1/calculateRoute/*' => Http::response(self::route($legs), 200, ['Cache-Control' => $cacheControl])]);
    }

    /**
     * Réponse Matrix v2 depuis une matrice de durées (distance = durée × 10 m).
     *
     * @param  list<list<int>>  $durations
     * @return array<string, mixed>
     */
    public static function matrix(array $durations): array
    {
        $data = [];

        foreach ($durations as $from => $row) {
            foreach ($row as $to => $seconds) {
                $data[] = ['originIndex' => $from, 'destinationIndex' => $to, 'routeSummary' => ['lengthInMeters' => $seconds * 10, 'travelTimeInSeconds' => $seconds]];
            }
        }

        return ['data' => $data, 'statistics' => ['totalCount' => count($data), 'successes' => count($data), 'failures' => 0]];
    }
}
