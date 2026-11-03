<?php

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Mobile\Sync\SyncCursor;
use App\Modules\Orders\Actions\ReplaceOrderContent;
use App\Modules\Orders\Models\Order;
use App\Modules\Organizations\Models\Organization;
use App\Modules\Packages\Models\Package;
use App\Modules\Stock\Models\StockLocation;
use Carbon\CarbonImmutable;
use Illuminate\Support\Carbon;
use Tests\Support\MobileUsers;

/**
 * Un colis supprimé au serveur disparaît de l'appareil. Les colis du dépôt ne sont pas un instantané et un appareil
 * qui synchronise tous les jours ne reçoit jamais de 410 : sans tombstone, le colis resterait sur l'appareil. Le journal
 * d'audit dit ce qui a été supprimé (colis, commande, contenu remplacé) ; aucun changement de schéma.
 */
beforeEach(function (): void {
    $this->seed();
    $this->org = authOrganization();
    [, $this->depot] = MobileUsers::depotAgent($this->org);
    $this->device = MobileUsers::headers($this, 'agent@depot.test');
    $this->order = Order::factory()->forOrganization($this->org)->create(['depot_id' => $this->depot->id, 'created_by' => authUser()->id]);
    $this->shelf = StockLocation::factory()->forDepot($this->depot)->create();
    $this->package = Package::factory()->create(['order_id' => $this->order->id, 'barcode' => 'D-1', 'current_stock_location_id' => $this->shelf->id]);
    $this->since = SyncCursor::encode(CarbonImmutable::now()->subMinute());
    $this->tombstones = function (?string $since = null): array {
        app('auth')->forgetGuards();

        return collect($this->flushHeaders()->withHeaders($this->device)->getJson('/api/v1/mobile/sync/changes?'.http_build_query(['scope' => "depot:{$this->depot->id}", 'since' => $since ?? $this->since]))
            ->assertOk()->json('tombstones'))->pluck('id')->all();
    };
    $this->backOffice = fn () => $this->actingAs(authUser(), 'sanctum')->withHeaders(['X-Organization-Id' => $this->org->id]);
});

it('sert une tombstone pour un colis supprimé au back-office', function (): void {
    ($this->backOffice)()->deleteJson("/api/v1/orders/{$this->order->id}/packages/{$this->package->id}")->assertNoContent();

    expect(($this->tombstones)())->toContain($this->package->id);
});

it('sert une tombstone pour les colis d’une commande supprimée', function (): void {
    ($this->backOffice)()->deleteJson("/api/v1/orders/{$this->order->id}")->assertNoContent();

    expect(($this->tombstones)())->toContain($this->package->id);
});

it('sert une tombstone pour les colis remplacés au ré-import', function (): void {
    app(ReplaceOrderContent::class)->execute($this->order, [], [], [], [], authUser());

    expect(($this->tombstones)())->toContain($this->package->id);
});

it('ne redit pas une suppression antérieure au curseur', function (): void {
    ($this->backOffice)()->deleteJson("/api/v1/orders/{$this->order->id}/packages/{$this->package->id}")->assertNoContent();
    Carbon::setTestNow(now()->addHour());

    expect(($this->tombstones)(SyncCursor::encode(CarbonImmutable::now()->subMinute())))->not->toContain($this->package->id);
});

it('ne dit rien des suppressions d’une autre organisation, ni d’un colis encore là', function (): void {
    $other = Organization::factory()->create();
    app(WriteAuditLog::class)->execute($other->id, null, 'deleted', Package::factory()->make(['id' => '01JZZZZZZZZZZZZZZZZZZZZZZZ']), [], null);
    // Un identifiant recréé (restauration) n'est pas une suppression.
    app(WriteAuditLog::class)->execute($this->org->id, null, 'deleted', $this->package, [], null);

    expect(($this->tombstones)())->not->toContain('01JZZZZZZZZZZZZZZZZZZZZZZZ')->not->toContain($this->package->id);
});
