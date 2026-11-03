<?php

use App\Modules\Mobile\Sync\SyncCursor;
use App\Modules\Packages\Models\Package;
use App\Modules\Receptions\Models\ReceptionPackage;
use App\Modules\Stock\Models\StockLocation;
use Carbon\CarbonImmutable;
use Illuminate\Support\Carbon;
use Tests\Support\DriverLoading;
use Tests\Support\MobileUsers;

/**
 * Le curseur : recouvrement de `mobile.sync.cursor_overlap_seconds` (une ligne re-servie est un simple remplacement
 * sur l'appareil), et au-delà de `mobile.sync.max_delta_days`, 410 : on refait le téléchargement initial du périmètre.
 */
beforeEach(function (): void {
    $this->seed();
    $this->s = DriverLoading::scenario();
    $this->scope = "depot:{$this->s->tour->depot_id}";
    $this->headers = MobileUsers::headers($this, 'agent@depot.test');
    $this->changes = fn (string $since, ?string $scope = null) => $this->withHeaders($this->headers)
        ->getJson('/api/v1/mobile/sync/changes?'.http_build_query(['scope' => $scope ?? $this->scope, 'since' => $since]));
});

it('recule le curseur de 120 secondes par défaut, selon la configuration', function (): void {
    Carbon::setTestNow('2026-11-01 10:00:00');

    expect(SyncCursor::decode(SyncCursor::now())->equalTo(CarbonImmutable::parse('2026-11-01 09:58:00')))->toBeTrue();

    config(['mobile.sync.cursor_overlap_seconds' => 30]);

    expect(SyncCursor::decode(SyncCursor::now())->equalTo(CarbonImmutable::parse('2026-11-01 09:59:30')))->toBeTrue();
});

it('re-sert une ligne écrite dans le recouvrement, à l’identique, puis plus du tout', function (): void {
    $written = CarbonImmutable::now()->addDay()->startOfMinute();
    Carbon::setTestNow($written);
    $link = ReceptionPackage::whereHas('package', fn ($q) => $q->where('barcode', 'B-1'))->sole();
    $link->update(['presence' => 'received', 'condition' => 'intact', 'status' => 'checked']);
    $row = fn (array $page) => collect($page['upserts']['receptionPackages'])->firstWhere('barcode', 'B-1');

    Carbon::setTestNow($written->addMinute());
    $first = ($this->changes)(SyncCursor::encode($written->subMinute()))->assertOk()->json();

    // Le curseur rendu une minute après l'écriture la précède d'une minute : la ligne revient au passage suivant, identique…
    Carbon::setTestNow($written->addMinutes(2));
    $second = ($this->changes)($first['cursor'])->assertOk()->json();

    expect($row($first))->not->toBeNull()->and($row($second))->toEqual($row($first));

    // … et plus du tout une fois le curseur rendu passé au-delà de l'écriture.
    Carbon::setTestNow($written->addMinutes(3));
    $third = ($this->changes)($second['cursor'])->assertOk()->json();
    Carbon::setTestNow($written->addMinutes(4));

    expect($row(($this->changes)($third['cursor'])->assertOk()->json()))->toBeNull();
});

it('ne fait pas d’un colis re-servi une tombstone : l’état courant décide des deux', function (): void {
    $location = StockLocation::factory()->create(['depot_id' => $this->s->tour->depot_id, 'status' => 'active']);
    $package = Package::where('barcode', 'B-1')->sole();
    $package->update(['current_stock_location_id' => $location->id]);
    $page = ($this->changes)(SyncCursor::encode(CarbonImmutable::now()->subMinute()))->assertOk()->json();

    expect(collect($page['tombstones'])->pluck('id')->all())->not->toContain($package->id)
        ->and(collect($page['upserts']['packages'])->pluck('id')->all())->toContain($package->id);
});

it('répond 410 resync_required à un curseur plus vieux que la limite, pour ce périmètre', function (): void {
    expect(config('mobile.sync.max_delta_days'))->toBe(14);

    ($this->changes)(SyncCursor::encode(CarbonImmutable::now()->subDays(14)->subMinute()))
        ->assertStatus(410)->assertJsonPath('code', 'resync_required');
    ($this->changes)(SyncCursor::encode(CarbonImmutable::now()->subDays(14)->addMinute()))->assertOk();
});

it('suit la limite configurée', function (): void {
    config(['mobile.sync.max_delta_days' => 1]);

    ($this->changes)(SyncCursor::encode(CarbonImmutable::now()->subDays(2)))->assertStatus(410);
});

it('dit d’abord que le périmètre est retiré, avant de parler du curseur', function (): void {
    ($this->changes)(SyncCursor::encode(CarbonImmutable::now()->subDays(30)), 'depot:01JZZZZZZZZZZZZZZZZZZZZZZZ')
        ->assertForbidden()->assertJsonPath('code', 'scope_revoked');
});
