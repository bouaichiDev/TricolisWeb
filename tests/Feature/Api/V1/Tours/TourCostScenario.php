<?php

use App\Modules\Orders\Models\Order;
use App\Modules\Orders\Models\OrderService;
use App\Modules\Resources\Models\ResourceCost;
use App\Modules\Tours\Enums\TourStopStatus;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Models\TourStop;
use App\Modules\Tours\Models\TourStopService;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** Pose un coût daté sur une ressource (morph = alias de la MorphMap). */
function costOn(object $test, string $type, string $id, string $costType, string|float $amount, ?string $from = null, ?string $to = null): void
{
    ResourceCost::create([
        'organization_id' => $test->organization->id, 'resource_type' => $type, 'resource_id' => $id,
        'cost_type' => $costType, 'amount' => $amount, 'currency_code' => $test->organization->currency_code,
        'valid_from' => $from, 'valid_to' => $to, 'created_at' => now(),
    ]);
}

function costTour(object $test, array $attributes = []): Tour
{
    return Tour::factory()->forOrganization($test->organization)->create($attributes);
}

function estimate(object $test, Tour $tour, ?object $as = null)
{
    return $test->actingAs($as ?? $test->user, 'sanctum')->withHeaders($test->headers)
        ->getJson("/api/v1/tours/{$tour->id}/cost-estimate");
}

/** Arrêt de la tournée, avec éventuellement une prestation affectée (prix client, devise de la commande). */
function stopWithService(object $test, Tour $tour, TourStopStatus $status, ?string $price = null, ?string $currency = null, bool $active = true): TourStop
{
    $stop = TourStop::factory()->forTour($tour)->create(['status' => $status]);
    if ($price !== null) {
        $order = Order::factory()->forOrganization($test->organization)->create(['currency_code' => $currency ?? $test->organization->currency_code]);
        $service = OrderService::factory()->forOrder($order)->create(['customer_total_price' => $price]);
        TourStopService::create(['tour_stop_id' => $stop->id, 'order_service_id' => $service->id, 'sequence_within_stop' => 1,
            'is_active_assignment' => $active, 'status' => 'pending']);
    }

    return $stop;
}

function linkRow(string $table, array $row): void
{
    DB::table($table)->insert(['id' => (string) Str::ulid()] + $row);
}
