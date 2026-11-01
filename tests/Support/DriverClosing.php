<?php

declare(strict_types=1);

namespace Tests\Support;

use App\Modules\Orders\Enums\OrderServiceStatus;
use App\Modules\Tours\Enums\TourStatus;
use App\Modules\Tours\Enums\TourStopStatus;
use App\Modules\Tours\Models\TourStop;
use Carbon\CarbonInterface;
use Illuminate\Testing\TestResponse;

/**
 * Une tournée partie, prête à être clôturée par son chauffeur (`DriverLoading`) :
 * B-1 livré, B-2 jamais chargé, son unique arrêt terminé, son service clos. Chaque
 * test y remet l'anomalie qu'il examine.
 */
final class DriverClosing
{
    public static function clean(object $scenario): TourStop
    {
        $scenario->tour->update(['status' => TourStatus::IN_PROGRESS, 'actual_start_at' => now()->subHours(4)]);
        ($scenario->line)('B-1')->orderService->forceFill(['status' => OrderServiceStatus::COMPLETED])->save();
        ($scenario->line)('B-1')->forceFill(['status' => 'delivered'])->save();
        $stop = TourStop::where('tour_id', $scenario->tour->id)->sole();
        $stop->update(['status' => TourStopStatus::COMPLETED, 'actual_arrival_at' => now()->subHours(2)]);

        return $stop;
    }

    /**
     * @param  array<string, mixed>  $operation
     * @return array<string, mixed>
     */
    public static function at(array $operation, ?CarbonInterface $when): array
    {
        return [...$operation, 'occurredAtDevice' => $when?->toIso8601String()];
    }

    /**
     * @param  list<array<string, mixed>>  $operations
     * @param  array<string, mixed>  $extra
     */
    public static function push(mixed $test, array $operations, array $extra = []): TestResponse
    {
        app('auth')->forgetGuards();

        return $test->withHeaders(MobileUsers::headers($test, 'chauffeur@depot.test'))
            ->postJson('/api/v1/mobile/sync/operations', ['protocol' => 1, 'operations' => $operations, ...$extra]);
    }

    /**
     * L'instantané du chauffeur.
     *
     * @return array<string, mixed>
     */
    public static function bootstrap(mixed $test): array
    {
        app('auth')->forgetGuards();

        return $test->withHeaders(MobileUsers::headers($test, 'chauffeur@depot.test'))->getJson('/api/v1/mobile/sync/bootstrap?scope=driver')->assertOk()->json();
    }
}
