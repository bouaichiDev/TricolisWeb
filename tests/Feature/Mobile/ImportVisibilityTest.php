<?php

use App\Modules\Customers\Models\Customer;
use App\Modules\Mobile\Sync\SyncCursor;
use App\Modules\Orders\Models\Order;
use App\Modules\Packages\Models\Package;
use App\Modules\Receptions\Actions\LinkOrderToReception;
use App\Modules\Receptions\Models\ReceptionPackage;
use App\Modules\Receptions\Services\ReceptionMembership;
use Carbon\CarbonImmutable;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Tests\Support\MobileUsers;
use Tests\Support\Receptions;

/**
 * Ce qu'un import écrit dans une longue transaction n'échappe pas au
 * curseur d'un appareil qui a synchronisé pendant ce temps, et une
 * réception dont les colis ont été remplacés revient avec sa liste complète.
 */
beforeEach(function (): void {
    $this->seed();
    $this->org = authOrganization();
    [, $this->depot] = MobileUsers::depotAgent($this->org);
    $this->customer = Customer::factory()->create(['organization_id' => $this->org->id, 'code' => 'ikea']);
    $this->headers = MobileUsers::headers($this, 'agent@depot.test');
    $this->changes = fn (string $since): array => $this->withHeaders($this->headers)
        ->getJson("/api/v1/mobile/sync/changes?scope=depot:{$this->depot->id}&since=".urlencode($since))->assertOk()->json();
});

it('livre une réception créée au début d’un import validé après le curseur de l’appareil', function (): void {
    $start = CarbonImmutable::parse('2026-10-31 08:00:00');
    Carbon::setTestNow($start);
    $order = Order::factory()->create(['organization_id' => $this->org->id, 'customer_id' => $this->customer->id, 'depot_id' => $this->depot->id]);
    Package::factory()->create(['order_id' => $order->id, 'barcode' => 'IMP-1']);

    DB::transaction(function () use ($order, $start): void {
        app(LinkOrderToReception::class)->execute($order, '77777', 0);
        Carbon::setTestNow($start->addSeconds(40)); // le fichier n'est validé que 40 s plus tard
    });

    $changes = ($this->changes)(SyncCursor::encode($start->addSeconds(15)));

    expect(collect($changes['upserts']['receptions'])->pluck('externalNumber')->all())->toContain('77777')
        ->and(collect($changes['upserts']['receptionPackages'])->pluck('barcode')->all())->toContain('IMP-1');
});

it('renvoie la réception avec la liste complète de ses colis quand ses liens sont remplacés', function (): void {
    $reception = Receptions::reception($this->customer, $this->depot, '45879', ['OLD-1']);
    Carbon::setTestNow(now()->addMinutes(5));
    $since = SyncCursor::encode(CarbonImmutable::now()->subMinute());
    $order = Order::whereHas('packages', fn ($q) => $q->where('barcode', 'OLD-1'))->sole();

    DB::transaction(function () use ($order, $reception): void {
        ReceptionPackage::where('reception_id', $reception->id)->delete();
        Package::where('order_id', $order->id)->delete();
        Package::factory()->create(['order_id' => $order->id, 'barcode' => 'NEW-1']);
        app(ReceptionMembership::class)->relink($order, [$reception->id]);
    });

    $changes = ($this->changes)($since);

    expect(collect($changes['upserts']['receptions'])->pluck('id')->all())->toBe([$reception->id])
        ->and(collect($changes['upserts']['receptionPackages'])->pluck('barcode')->all())->toBe(['NEW-1']);
});
