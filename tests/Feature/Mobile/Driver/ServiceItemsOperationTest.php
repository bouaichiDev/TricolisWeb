<?php

use App\Modules\Documents\Models\DocumentLink;
use App\Modules\Orders\Enums\OrderServiceStatus;
use App\Modules\Orders\Models\OrderLine;
use App\Modules\Orders\Models\OrderService;
use App\Modules\Packages\Models\Package;
use App\Modules\Packages\Models\PackageOrderLine;
use App\Modules\Statuses\Models\Status;
use App\Modules\Statuses\Services\StatusMachine;
use App\Modules\Tours\Enums\TourStatus;
use App\Modules\Tours\Enums\TourStopStatus;
use App\Modules\Tours\Models\ServiceExecution;
use App\Modules\Tours\Models\ServiceExecutionItem;
use App\Modules\Tours\Models\TourStop;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\Support\DriverLoading;
use Tests\Support\MobileUsers;

/**
 * Le compte rendu d'une prestation article par article : les articles sont
 * ceux des colis du service, jamais toute la commande ; quantités réalisées,
 * non réalisées, manquantes, abîmées, motif ; photos.
 */
beforeEach(function (): void {
    Storage::fake('local');
    $this->seed();
    $this->s = DriverLoading::scenario();
    $this->s->tour->update(['status' => TourStatus::IN_PROGRESS]);
    TourStop::where('tour_id', $this->s->tour->id)->update(['status' => TourStopStatus::ARRIVED->value]);
    $b1 = Package::where('barcode', 'B-1')->sole();
    $this->wardrobe = OrderLine::factory()->create(['order_id' => $b1->order_id, 'name' => 'Armoire PAX', 'quantity' => 2]);
    $this->bed = OrderLine::factory()->create(['order_id' => $b1->order_id, 'name' => 'Lit MALM', 'quantity' => 1]);
    $this->foreign = OrderLine::factory()->create(['name' => 'Article d’une autre commande']);
    PackageOrderLine::create(['package_id' => $b1->id, 'order_line_id' => $this->wardrobe->id, 'quantity' => 2]);
    PackageOrderLine::create(['package_id' => Package::where('barcode', 'B-2')->sole()->id, 'order_line_id' => $this->bed->id, 'quantity' => 1]);
    $this->service = OrderService::findOrFail(($this->s->line)('B-1')->order_service_id);
    $this->service->update(['required_time_minutes' => 60, 'status' => OrderServiceStatus::PLANNED]);
    $this->headers = MobileUsers::headers($this, 'chauffeur@depot.test');
    $this->op = fn (string $type, array $payload = []): array => DriverLoading::operation($type, $this->s->tour, ['orderServiceId' => $this->service->id, ...$payload]);
    $this->push = fn (array $operations): array => $this->withHeaders($this->headers)
        ->postJson('/api/v1/mobile/sync/operations', ['protocol' => 1, 'operations' => $operations])->assertOk()->json('results');
    ($this->push)([($this->op)('tour.service.start')]);
});

it('sert les articles de la prestation : ceux de ses colis, avec leurs quantités', function (): void {
    $stop = collect($this->withHeaders($this->headers)->getJson('/api/v1/mobile/sync/bootstrap?scope=driver')->json('entities.tourStops'))->sole();

    expect(collect($stop['services'][0]['articles'])->sortBy('name')->values()->all())->toBe([
        ['orderLineId' => $this->wardrobe->id, 'name' => 'Armoire PAX', 'articleCode' => $this->wardrobe->article_code, 'quantity' => 2],
        ['orderLineId' => $this->bed->id, 'name' => 'Lit MALM', 'articleCode' => $this->bed->article_code, 'quantity' => 1],
    ]);
});

it('enregistre le compte rendu par article et sa photo, une seule fois', function (): void {
    $file = UploadedFile::fake()->image('pied.jpg', 40, 40);
    $sha = hash_file('sha256', $file->getRealPath());
    $this->withHeaders($this->headers + ['Accept' => 'application/json'])->post('/api/v1/mobile/sync/media', ['file' => $file, 'sha256' => $sha, 'operationId' => (string) Str::uuid()])->assertCreated();
    app('auth')->forgetGuards();
    $end = ($this->op)('tour.service.end', ['items' => [
        ['orderLineId' => $this->wardrobe->id, 'done' => 1, 'damaged' => 1, 'reason' => 'Pied cassé'],
        ['orderLineId' => $this->bed->id, 'done' => 1],
    ], 'photoSha256s' => [$sha]]);

    [$result] = ($this->push)([$end]);
    ($this->push)([$end]);
    ($this->push)([($this->op)('tour.service.end', ['items' => [['orderLineId' => $this->bed->id, 'missing' => 1, 'reason' => 'x']]])]);

    expect($result['result'])->toBe('accepted')
        ->and(ServiceExecutionItem::count())->toBe(2)
        ->and(ServiceExecutionItem::where('order_line_id', $this->wardrobe->id)->sole()->only(['quantity_done', 'quantity_damaged', 'reason']))
        ->toEqual(['quantity_done' => '1.000', 'quantity_damaged' => '1.000', 'reason' => 'Pied cassé'])
        ->and(DocumentLink::where('entity_type', 'service_execution')->count())->toBe(1);
});

it('refuse un article étranger, une quantité non réalisée sans motif, plus que la quantité de la prestation', function (array $item): void {
    // `orderLineId` à null : l'article d'une autre commande.
    $line = array_key_exists('orderLineId', $item) ? $this->foreign->id : $this->wardrobe->id;
    [$result] = ($this->push)([($this->op)('tour.service.end', ['items' => [[...$item, 'orderLineId' => $line, 'done' => $item['done'] ?? 1]]])]);

    expect($result['code'])->toBe('invalid')->and(ServiceExecutionItem::count())->toBe(0)
        ->and(ServiceExecution::sole()->ended_at)->toBeNull();
})->with([
    'étranger' => [['orderLineId' => null]],
    'sans motif' => [['notDone' => 1]],
    'trop' => [['done' => 3]],
    'reste non déclaré sans motif' => [['done' => 1]],
]);

it('refuse un même article déclaré deux fois, et compte au millième', function (): void {
    $twice = ['items' => [['orderLineId' => $this->bed->id, 'done' => 1], ['orderLineId' => $this->bed->id, 'done' => 1]]];
    [$duplicate] = ($this->push)([($this->op)('tour.service.end', $twice)]);
    [$thousandths] = ($this->push)([($this->op)('tour.service.end', ['items' => [
        ['orderLineId' => $this->wardrobe->id, 'done' => 1.7, 'notDone' => 0.1, 'missing' => 0.2, 'reason' => 'Étagère absente'],
        ['orderLineId' => $this->bed->id, 'done' => 1],
    ]])]);

    expect($duplicate['code'])->toBe('invalid')->and($thousandths['result'])->toBe('accepted')
        ->and(ServiceExecutionItem::where('order_line_id', $this->wardrobe->id)->sole()->only(['quantity_done', 'quantity_missing']))
        ->toEqual(['quantity_done' => '1.700', 'quantity_missing' => '0.200']);
});

it('refuse une issue dont le statut a été désactivé depuis le téléchargement', function (): void {
    Status::where('source', 'order_service')->where('code', 'failed')->update(['active' => false]);
    app(StatusMachine::class)->flush();

    [$result] = ($this->push)([($this->op)('tour.service.close', ['status' => 'failed', 'reason' => 'Mur fragile'])]);

    expect($result['code'])->toBe('invalid');
});
