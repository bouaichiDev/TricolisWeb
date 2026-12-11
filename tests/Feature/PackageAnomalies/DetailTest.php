<?php

use App\Modules\PackageAnomalies\Models\PackageAnomaly;
use App\Modules\Stock\Models\StockAdjustmentRequest;
use App\Modules\Tracking\Models\TrackingEvent;
use App\Modules\Tracking\Models\TrackingEventDefinition;
use Tests\Support\PackageAnomalies;
use Tests\Support\StockAdjustments;

/**
 * Le détail montre séparément ce que l'écran doit distinguer : le stock disponible,
 * l'anomalie, les mouvements de régularisation. L'historique se lit avec
 * `packages.view_anomalies`, sans ouvrir tout le journal (`audit.view`).
 */
beforeEach(function (): void {
    $this->seed();
    $this->s = PackageAnomalies::scenario($this);
    $this->package = ($this->s->package)('B-1');
    $this->show = fn (string $id) => PackageAnomalies::admin()->getJson("/api/v1/package-anomalies/{$id}")->assertOk()->json('data');
});

it('rend l’historique : audit de l’anomalie, du colis, de ses lignes ; notes ; retours ; suivi', function (): void {
    TrackingEvent::factory()->create(['organization_id' => $this->s->org->id, 'order_id' => $this->package->order_id, 'event_type' => 'pris_en_charge', 'status' => 'loaded', 'occurred_at' => now()->subDay()]);
    PackageAnomalies::closeWithMissing($this, $this->s);
    $anomaly = PackageAnomaly::sole();
    PackageAnomalies::admin()->postJson("/api/v1/package-anomalies/{$anomaly->id}/notes", ['note' => 'Appel chauffeur'])->assertCreated();

    $detail = PackageAnomalies::memberWith(['packages.view_anomalies'])->getJson("/api/v1/package-anomalies/{$anomaly->id}")->assertOk()->json('data');
    $actions = collect($detail['history'])->where('kind', 'audit')->pluck('action')->all();
    $opened = collect($detail['history'])->firstWhere('action', 'package_anomaly.opened');

    expect($actions)->toContain('package_anomaly.opened', 'package_anomaly.note_added', 'package_anomaly.investigating', 'order_service_package.loaded')
        ->and(collect($detail['history'])->where('kind', 'tracking')->first())->toMatchArray(['action' => 'pris_en_charge', 'status' => 'loaded'])
        ->and($detail['notes'][0])->toMatchArray(['note' => 'Appel chauffeur'])
        ->and($detail['returnLines'][0])->toMatchArray(['tourNumber' => 'T-MOI', 'confirmedAt' => null, 'missing' => true])
        ->and($detail['availableActions'])->toBe(['note', 'found', 'regularize'])
        ->and(collect($detail['history'])->pluck('at')->all())->toBe(collect($detail['history'])->pluck('at')->sortDesc()->values()->all())
        ->and($opened['userName'])->not->toBeNull()->and($opened['newValues'])->toMatchArray(['status' => 'open']);
});

it('n’emporte pas l’audit d’un autre colis', function (): void {
    PackageAnomalies::admin()->postJson('/api/v1/package-anomalies', ['packageId' => ($this->s->package)('B-2')->id, 'type' => 'damaged', 'reason' => 'Autre colis'])->assertCreated();
    $id = PackageAnomalies::admin()->postJson('/api/v1/package-anomalies', ['packageId' => $this->package->id, 'type' => 'damaged', 'reason' => 'Ce colis'])->assertCreated()->json('data.id');

    $reasons = collect(($this->show)($id)['history'])->where('action', 'package_anomaly.opened')->pluck('reason')->all();

    expect($reasons)->toBe(['Ce colis']);
});

it('distingue stock disponible, anomalie et régularisation', function (): void {
    $link = PackageAnomalies::linkToStock($this->package, '2', '10');
    PackageAnomalies::closeWithMissing($this, $this->s);
    $anomaly = PackageAnomaly::sole();

    $open = ($this->show)($anomaly->id);
    expect($open['stock']['operational'])->toMatchArray(['available' => false, 'heldByAnomaly' => true])
        ->and($open['stock']['lines'][0])->toMatchArray(['state' => 'tracked', 'quantity' => '2.000', 'stockItemId' => $link->item->id, 'quantityOnHand' => '10.000', 'reservedQuantity' => '0.000', 'availableQuantity' => '10.000'])
        ->and($open['regularization'])->toBe(['requests' => [], 'movements' => []]);

    PackageAnomalies::admin()->postJson("/api/v1/package-anomalies/{$anomaly->id}/notes", ['note' => 'Recherches'])->assertCreated();
    PackageAnomalies::admin()->postJson("/api/v1/package-anomalies/{$anomaly->id}/regularize", ['reason' => 'Perdu'])->assertOk();
    $pending = ($this->show)($anomaly->id);
    expect($pending['regularization']['requests'][0])->toMatchArray(['status' => 'pending', 'statusLabel' => 'En attente', 'displayedQuantity' => '10.000', 'requestedQuantity' => '8.000', 'stockMovementId' => null])
        ->and($pending['regularization']['movements'])->toBe([])
        ->and($pending['stock']['lines'][0]['quantityOnHand'])->toBe('10.000');

    StockAdjustments::approve(StockAdjustmentRequest::sole())->assertOk();
    $final = ($this->show)($anomaly->id);
    expect($final['regularization']['movements'][0])->toMatchArray(['quantity' => '2.000', 'movementType' => 'adjustment', 'direction' => 'outbound'])
        ->and($final['stock']['lines'][0]['quantityOnHand'])->toBe('8.000')
        ->and($final['stock']['operational'])->toMatchArray(['available' => false, 'heldByAnomaly' => true])
        ->and($final['availableActions'])->toBe(['reappear'])->and($final['approvedRegularization'][0])->toMatchArray(['quantity' => '2.000']);
});

it('dit qu’un article est déjà sorti à la confirmation de la commande', function (): void {
    $link = PackageAnomalies::linkToStock($this->package, '2', '10');
    PackageAnomalies::consume($link, $this->s->org->id);
    $id = PackageAnomalies::admin()->postJson('/api/v1/package-anomalies', ['packageId' => $this->package->id, 'type' => 'damaged', 'reason' => 'Abîmé'])->assertCreated()->json('data.id');

    expect(($this->show)($id)['stock']['lines'][0])->toMatchArray(['state' => 'consumed', 'quantityOnHand' => '8.000', 'consumedQuantity' => '2.000']);
});

it('signale l’anomalie sur le détail du colis (packages.view), sans rien sur un colis sain', function (): void {
    $url = "/api/v1/orders/{$this->package->order_id}/packages/{$this->package->id}";

    PackageAnomalies::admin()->getJson($url)->assertOk()->assertJsonPath('data.inAnomaly', false)->assertJsonPath('data.anomaly', null);

    $id = PackageAnomalies::admin()->postJson('/api/v1/package-anomalies', ['packageId' => $this->package->id, 'type' => 'missing', 'reason' => 'Inventaire'])->assertCreated()->json('data.id');

    PackageAnomalies::admin()->getJson($url)->assertOk()->assertJsonPath('data.inAnomaly', true)
        ->assertJsonPath('data.anomaly.id', $id)->assertJsonPath('data.anomaly.type', 'missing')->assertJsonPath('data.anomaly.status', 'open');

    PackageAnomalies::admin()->postJson("/api/v1/package-anomalies/{$id}/found", ['reason' => 'Retrouvé'])->assertOk();
    PackageAnomalies::admin()->getJson($url)->assertOk()->assertJsonPath('data.inAnomaly', false);
});

it('reste en anomalie sur le détail du colis tant qu’une régularisation le retient', function (): void {
    $url = "/api/v1/orders/{$this->package->order_id}/packages/{$this->package->id}";
    $id = PackageAnomalies::openManual($this->package);
    PackageAnomalies::note($id);
    PackageAnomalies::regularize($id)->assertOk()->assertJsonPath('data.status.code', 'regularized');

    PackageAnomalies::admin()->getJson($url)->assertOk()->assertJsonPath('data.inAnomaly', true)
        ->assertJsonPath('data.anomaly.id', $id)->assertJsonPath('data.anomaly.status', 'regularized');

    $back = PackageAnomalies::admin()->postJson('/api/v1/package-anomalies', ['packageId' => $this->package->id, 'type' => 'reappeared', 'reason' => 'Revenu'])->assertCreated()->json('data.id');
    PackageAnomalies::admin()->getJson($url)->assertOk()->assertJsonPath('data.anomaly.id', $back);

    PackageAnomalies::admin()->postJson("/api/v1/package-anomalies/{$back}/found", ['reason' => 'Contrôlé'])->assertOk();
    PackageAnomalies::admin()->getJson($url)->assertOk()->assertJsonPath('data.inAnomaly', false)->assertJsonPath('data.anomaly', null);
});

it('ne publie une étape de suivi que si l’organisation l’a décrite', function (): void {
    $id = PackageAnomalies::admin()->postJson('/api/v1/package-anomalies', ['packageId' => $this->package->id, 'type' => 'missing', 'reason' => 'Inventaire'])->assertCreated()->json('data.id');
    $count = TrackingEvent::count();

    PackageAnomalies::admin()->postJson("/api/v1/package-anomalies/{$id}/found", ['reason' => 'Retrouvé'])->assertOk();
    expect(TrackingEvent::count())->toBe($count);

    TrackingEventDefinition::create(['organization_id' => $this->s->org->id, 'source_type' => 'package_anomaly', 'status_code' => 'found', 'code' => 'colis_retrouve', 'title' => 'Colis retrouvé', 'position' => 90, 'active' => true]);
    $second = PackageAnomalies::admin()->postJson('/api/v1/package-anomalies', ['packageId' => $this->package->id, 'type' => 'missing', 'reason' => 'Encore'])->assertCreated()->json('data.id');
    PackageAnomalies::admin()->postJson("/api/v1/package-anomalies/{$second}/found", ['reason' => 'Retrouvé'])->assertOk();

    expect(TrackingEvent::where('event_type', 'colis_retrouve')->sole()->order_id)->toBe($this->package->order_id);
});
