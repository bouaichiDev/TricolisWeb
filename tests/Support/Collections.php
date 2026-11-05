<?php

declare(strict_types=1);

namespace Tests\Support;

use App\Modules\Collections\Actions\SaveCollection;
use App\Modules\Orders\Models\OrderService;
use App\Modules\Tours\Enums\TourStatus;
use App\Modules\Tours\Enums\TourStopStatus;
use App\Modules\Tours\Models\TourStop;
use App\Shared\Support\AuditContext;

/**
 * Le chauffeur de `DriverLoading`, tournée partie et arrêts atteints, avec un encaissement attendu en CHF sur le service
 * de B-1 ; et l'opération `tour.collection.declare` telle que l'appareil l'envoie.
 */
final class Collections
{
    public static function scenario(string $expected = '100.00'): object
    {
        $s = DriverLoading::scenario();
        $s->tour->update(['status' => TourStatus::IN_PROGRESS]);
        TourStop::where('tour_id', $s->tour->id)->update(['status' => TourStopStatus::ARRIVED->value]);
        $s->service = OrderService::with('order')->findOrFail(($s->line)('B-1')->order_service_id);
        $s->service->order->update(['currency_code' => 'CHF']);
        $s->stop = TourStop::where('tour_id', $s->tour->id)->whereHas('services', static fn ($planned) => $planned->where('order_service_id', $s->service->id))->sole();
        $s->collection = app(SaveCollection::class)->execute($s->service, ['expectedAmount' => $expected, 'beneficiary' => 'IKEA Suisse SA', 'reference' => 'FACT-1'], new AuditContext($s->org->id, authUser()));

        return $s;
    }

    /**
     * @param  array<string, mixed>  $payload
     * @return array<string, mixed>
     */
    public static function declare(object $s, array $payload = []): array
    {
        return DriverLoading::operation('tour.collection.declare', $s->tour, [
            'stopId' => $s->stop->id, 'orderServiceId' => $s->service->id, 'amount' => 40, 'method' => 'cash', 'reference' => null, ...$payload,
        ]);
    }
}
