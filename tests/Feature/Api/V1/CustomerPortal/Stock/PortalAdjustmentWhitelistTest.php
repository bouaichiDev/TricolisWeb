<?php

use App\Modules\Customers\Models\Customer;
use App\Modules\Organizations\Models\Organization;
use App\Modules\Stock\Models\StockAdjustmentRequest;
use App\Modules\Stock\Models\StockMovement;
use Database\Seeders\CustomerPortalDemoSeeder;
use Tests\Support\CustomerPortal;
use Tests\Support\CustomerPortalStock;
use Tests\Support\StockAdjustments;

/**
 * Au portail, une demande de correction sort en liste blanche : ce qui concerne le client, jamais le commentaire du valideur, ni
 * qui a décidé, ni le mouvement interne. Une réponse ne sort que si elle a été écrite pour lui.
 */
beforeEach(function (): void {
    $this->seed();
    $this->seed(CustomerPortalDemoSeeder::class);
    CustomerPortalStock::enable();
    $this->location = CustomerPortalStock::location('A-01');
    $this->item = CustomerPortalStock::item('ikea', 'ART-WHITE');
    CustomerPortalStock::receive($this->item, $this->location, '50');
    $this->headers = CustomerPortal::headers('admin@ikea.test');
    $this->id = $this->withHeaders($this->headers)->postJson('/api/v1/customer/stock/adjustment-requests', [
        'stockItemId' => $this->item->id, 'stockLocationId' => $this->location->id, 'requestedQuantity' => '47', 'reason' => 'Inventaire',
    ])->assertCreated()->json('data.id');
    $this->request = StockAdjustmentRequest::findOrFail($this->id);
    $this->view = fn () => $this->withHeaders(CustomerPortal::headers('admin@ikea.test'))->getJson("/api/v1/customer/stock/adjustment-requests/{$this->id}");
});

it('ne sort que les champs de la liste blanche, à la clé près', function (): void {
    StockAdjustments::reject($this->request, ['reviewComment' => 'Enquête : le chauffeur Marc a perdu le carton'])->assertOk();

    $data = ($this->view)()->assertOk()->json('data');

    expect(array_keys($data))->toEqualCanonicalizing([
        'id', 'stockItem', 'location', 'displayedQuantity', 'requestedQuantity', 'difference', 'reason', 'comment', 'status', 'isPending', 'customerMessage', 'reviewedAt', 'createdAt',
    ])
        ->and(array_keys($data['stockItem']))->toEqualCanonicalizing(['id', 'articleCode', 'description'])
        ->and(json_encode($data, JSON_UNESCAPED_UNICODE))->not->toContain('Marc')->not->toContain('reviewedBy')->not->toContain('reviewer')->not->toContain('stockMovement')->not->toContain('requestedBy')
        ->and($data['customerMessage'])->toBeNull();
});

it('garde le commentaire interne dans la liste aussi', function (): void {
    StockAdjustments::reject($this->request, ['reviewComment' => 'Note interne Marc'])->assertOk();

    $list = $this->withHeaders(CustomerPortal::headers('admin@ikea.test'))->getJson('/api/v1/customer/stock/adjustment-requests')->assertOk();

    expect($list->getContent())->not->toContain('Marc')->not->toContain('reviewComment');
});

it('ne laisse sortir qu’un texte écrit pour le client, distinct du commentaire interne', function (): void {
    StockAdjustments::reject($this->request, ['reviewComment' => 'Note interne Marc', 'customerMessage' => 'Votre stock est juste, nous avons recompté.'])->assertOk();

    $data = ($this->view)()->assertOk()->json('data');

    expect($data['customerMessage'])->toBe('Votre stock est juste, nous avons recompté.')
        ->and(json_encode($data, JSON_UNESCAPED_UNICODE))->not->toContain('Marc');
    // Le back-office lit les deux.
    expect($this->request->fresh()->review_comment)->toBe('Note interne Marc')->and($this->request->customerReply()->value('message'))->toBe('Votre stock est juste, nous avons recompté.');
});

it('borne la réponse au client', function (): void {
    StockAdjustments::reject($this->request, ['reviewComment' => 'Note', 'customerMessage' => str_repeat('x', 1001)])->assertUnprocessable()->assertJsonValidationErrors('customerMessage');

    expect($this->request->fresh()->isPending())->toBeTrue();
});

it('ne montre rien à un autre client de la même organisation, ni à une autre organisation', function (): void {
    StockAdjustments::reject($this->request, ['reviewComment' => 'Note', 'customerMessage' => 'Réponse'])->assertOk();

    // Autre client, même organisation : la demande lui est déplacée le temps de la lecture.
    $other = Customer::factory()->create(['organization_id' => $this->request->organization_id]);
    $this->request->forceFill(['customer_id' => $other->id])->save();
    ($this->view)()->assertNotFound();
    $this->withHeaders(CustomerPortal::headers('admin@ikea.test'))->getJson('/api/v1/customer/stock/adjustment-requests')->assertOk()->assertJsonCount(0, 'data');

    // Autre organisation, même client : le périmètre lit les deux.
    $this->request->forceFill(['customer_id' => $this->item->customer_id, 'organization_id' => Organization::factory()->create()->id])->save();
    ($this->view)()->assertNotFound();
});

it('n’expose du mouvement que ce que le client connaît : sa demande, pas un geste interne', function (): void {
    StockAdjustments::approve($this->request)->assertOk();
    $approved = StockMovement::where('source_entity_id', $this->id)->sole();
    $internal = StockMovement::factory()->create(['stock_item_id' => $this->item->id, 'source_entity_type' => 'order_line', 'source_entity_id' => '01JQZ0000000000000INTERNAL']);

    $rows = collect($this->withHeaders(CustomerPortal::headers('admin@ikea.test'))->getJson('/api/v1/customer/stock/movements?perPage=100')->assertOk()->json('data'))->keyBy('id');

    expect($rows[$approved->id]['sourceEntityId'])->toBe($this->id)
        ->and($rows[$internal->id]['sourceEntityType'])->toBeNull()->and($rows[$internal->id]['sourceEntityId'])->toBeNull()
        ->and(array_keys($rows[$approved->id]))->not->toContain('notes')->not->toContain('createdBy');
});

it('ne laisse pas sonder un geste interne par les filtres d’origine des mouvements', function (): void {
    StockAdjustments::approve($this->request)->assertOk();
    $approved = StockMovement::where('source_entity_id', $this->id)->sole();
    $internalId = '01JQZ00000000000000000000A';
    StockMovement::factory()->create(['stock_item_id' => $this->item->id, 'source_entity_type' => 'order_line', 'source_entity_id' => $internalId]);
    $get = fn (string $query) => $this->withHeaders(CustomerPortal::headers('admin@ikea.test'))->getJson('/api/v1/customer/stock/movements?'.$query);

    // Le type interne est refusé, et l'identifiant interne seul ne trouve rien : la réponse ne confirme pas qu'il existe.
    $get('sourceEntityType=order_line')->assertUnprocessable()->assertJsonValidationErrors('sourceEntityType');
    $get('sourceEntityType=package_anomaly_reintegration')->assertUnprocessable();
    $get("sourceEntityId={$internalId}")->assertOk()->assertJsonCount(0, 'data');
    $get("sourceEntityType=order&sourceEntityId={$internalId}")->assertOk()->assertJsonCount(0, 'data');
    // Ce que le client connaît reste filtrable.
    $get("sourceEntityType=stock_adjustment_request&sourceEntityId={$this->id}")->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $approved->id);
    $get('sourceEntityType=order')->assertOk();
});

it('filtre les mouvements sur le jour de l’organisation, celui que l’écran affiche', function (): void {
    $organization = Organization::findOrFail($this->request->organization_id);
    $organization->forceFill(['timezone' => 'Africa/Casablanca'])->save();
    $movement = StockMovement::where('stock_item_id', $this->item->id)->firstOrFail();
    // 00:30 le 2 juillet à Casablanca, encore le 1er en UTC.
    StockMovement::whereKey($movement->id)->update(['created_at' => '2026-07-01 23:30:00']);

    $on = fn (string $day) => $this->withHeaders(CustomerPortal::headers('admin@ikea.test'))->getJson("/api/v1/customer/stock/movements?createdFrom={$day}&createdTo={$day}&perPage=100")->assertOk()->json('data');

    expect(collect($on('2026-07-02'))->pluck('id'))->toContain($movement->id)
        ->and(collect($on('2026-07-01'))->pluck('id'))->not->toContain($movement->id);
});
