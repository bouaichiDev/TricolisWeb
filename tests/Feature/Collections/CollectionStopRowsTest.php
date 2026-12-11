<?php

use App\Modules\Collections\Actions\SaveCollection;
use App\Modules\Mobile\Sync\StopRows;
use App\Modules\Orders\Models\OrderService;
use App\Modules\Statuses\Models\Status;
use App\Modules\Tours\Models\TourStopService;
use App\Shared\Support\AuditContext;
use Database\Seeders\CollectionStatusSeeder;
use Database\Seeders\ProductionSeeder;
use Illuminate\Support\Facades\DB;
use Tests\Support\Collections;

/**
 * Ce que la synchronisation sert d'un encaissement, service par service, et ce qu'elle coûte : deux requêtes de plus
 * pour tous les services d'un coup, jamais une par service.
 */
beforeEach(function (): void {
    $this->seed();
    $this->s = Collections::scenario();
    $this->queries = function (): int {
        DB::flushQueryLog();
        DB::enableQueryLog();
        StopRows::forTours([$this->s->tour->id]);
        $count = count(DB::getQueryLog());
        DB::disableQueryLog();

        return $count;
    };
});

it('sert l’encaissement d’un service, et null au service qui n’en a pas', function (): void {
    $bare = OrderService::factory()->create(['order_id' => $this->s->service->order_id]);
    TourStopService::factory()->forStop($this->s->stop)->create(['order_service_id' => $bare->id, 'is_active_assignment' => true, 'sequence_within_stop' => 5]);
    $services = collect(StopRows::forTours([$this->s->tour->id], $this->s->stop->id)[0]['services'])->keyBy('id');

    expect($services[$bare->id]['collection'])->toBeNull()
        ->and($services[$this->s->service->id]['collection'])->toBe([
            'id' => $this->s->collection->id, 'expected' => 100.0, 'currency' => 'CHF', 'beneficiary' => 'IKEA Suisse SA', 'reference' => 'FACT-1',
            'declared' => 0.0, 'validated' => 0.0, 'remaining' => 100.0, 'settled' => false, 'declarations' => [],
        ]);
});

it('lit les encaissements en un nombre de requêtes qui ne suit pas le nombre de services', function (): void {
    $before = ($this->queries)();
    foreach (range(1, 5) as $i) {
        $service = OrderService::factory()->create(['order_id' => $this->s->service->order_id]);
        TourStopService::factory()->forStop($this->s->stop)->create(['order_service_id' => $service->id, 'is_active_assignment' => true, 'sequence_within_stop' => $i + 1]);
        app(SaveCollection::class)->execute($service, ['expectedAmount' => "{$i}0.00"], new AuditContext($this->s->org->id, authUser()));
    }

    expect(($this->queries)())->toBe($before)
        ->and(collect(StopRows::forTours([$this->s->tour->id], $this->s->stop->id)[0]['services'])->whereNotNull('collection')->count())->toBe(6);
});

it('sème les codes que la configuration désigne, à l’installation, sans doublon au rejeu', function (): void {
    $this->seed(ProductionSeeder::class);
    $this->seed(CollectionStatusSeeder::class);
    $codes = static fn (string $source): array => Status::where('source', $source)->where('active', true)->orderBy('position')->pluck('code')->all();

    expect($codes('order_service_collection'))->toBe(array_values((array) config('collections.statuses')))
        ->and($codes('collection_declaration'))->toBe(array_values((array) config('collections.declaration_statuses')))
        ->and(Status::where('source', 'collection_declaration')->where('code', 'rejected')->value('requires_reason'))->toBeTrue();
});
