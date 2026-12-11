<?php

use App\Modules\Audit\Models\AuditLog;
use App\Modules\Customers\Models\Customer;
use App\Modules\Packages\Models\Package;
use App\Modules\Receptions\Models\Reception;
use App\Modules\Receptions\Models\ReceptionPackage;
use Illuminate\Support\Carbon;
use Tests\Support\Mobile\SyncChain;
use Tests\Support\MobileTours;

/**
 * Un colis déclaré manquant à sa réception ne devient pas « prêt » : personne ne l'a vu. Conflit avec un message clair ;
 * un constat ultérieur le corrige. Les colis sans réception (la plupart), attendus ou reçus, se préparent comme avant.
 */
beforeEach(function (): void {
    $this->seed();
    $this->c = SyncChain::start($this);
});

it('met en conflit la préparation à « prêt » d’un colis déclaré manquant, sans rien écrire', function (): void {
    $c = $this->c;
    $c->push('depot', [$c->check('C-1', 'missing')]);

    [$result] = $c->push('depot', [$c->prepare('C-1')]);

    expect($result['result'])->toBe('conflict')->and($result['message'])->toContain('manquant')
        ->and($result['current']['preparation'])->toBe('pending')
        ->and($c->line('C-1')->status)->toBe('pending')
        ->and(AuditLog::where('action', 'order_service_package.prepared')->count())->toBe(0);
});

it('laisse un constat ultérieur corriger, puis préparer', function (): void {
    $c = $this->c;
    [$missing] = $c->push('depot', [$c->check('C-1', 'missing')]);
    $c->push('depot', [$c->prepare('C-1')]);

    [$found] = $c->push('depot', [$c->check('C-1', 'received', $missing['version'])]);
    [$prepared] = $c->push('depot', [$c->prepare('C-1')]);

    expect($found['result'])->toBe('accepted')->and($prepared['result'])->toBe('accepted')
        ->and($c->line('C-1')->status)->toBe('prepared');
});

it('laisse signaler un colis manquant : seul « prêt » est refusé', function (): void {
    $c = $this->c;
    $c->push('depot', [$c->check('C-1', 'missing')]);

    [$result] = $c->push('depot', [$c->operation('tour.package.prepare', ['packageBarcode' => 'C-1', 'status' => 'missing', 'comment' => 'Pas sur le quai', 'expectedStatus' => 'pending'])]);

    expect($result['result'])->toBe('accepted')->and($c->line('C-1')->status)->toBe('missing');
});

it('prépare sans changement un colis sans réception, attendu ou reçu', function (): void {
    $c = $this->c;
    $order = $c->line('C-1')->package->order;
    MobileTours::plan($c->tour, $order, [Package::factory()->create(['order_id' => $order->id, 'barcode' => 'SANS-RECEPTION'])], 2);
    $c->push('depot', [$c->check('C-2')]);

    $results = $c->push('depot', [$c->prepare('SANS-RECEPTION'), $c->prepare('C-1'), $c->prepare('C-2')]);

    expect(array_column($results, 'result'))->toBe(['accepted', 'accepted', 'accepted']);
});

it('retient le constat le plus récent quand le colis passe par deux réceptions', function (string $latest, string $expected): void {
    $c = $this->c;
    $package = $c->line('C-1')->package;
    $second = Reception::create([
        'organization_id' => $c->org->id, 'customer_id' => Customer::where('code', 'ikea')->sole()->id, 'depot_id' => $c->depot->id, 'external_number' => 'REPRISE', 'status' => 'in_progress',
    ]);
    ReceptionPackage::where('package_id', $package->id)->sole()->forceFill([
        'presence' => $latest === 'missing' ? 'received' : 'missing', 'condition' => $latest === 'missing' ? 'intact' : 'unknown', 'status' => 'checked', 'checked_at' => now()->subHour(),
    ])->save();
    ReceptionPackage::create(['reception_id' => $second->id, 'package_id' => $package->id])->forceFill([
        'presence' => $latest, 'condition' => $latest === 'missing' ? 'unknown' : 'intact', 'status' => 'checked', 'checked_at' => now(),
    ])->save();

    [$result] = $c->push('depot', [$c->prepare('C-1')]);

    expect($result['result'])->toBe($expected);
})->with([['missing', 'conflict'], ['received', 'accepted']]);

it('ne compte pas pour constat un second lien attendu que personne n’a vérifié', function (): void {
    $c = $this->c;
    $package = $c->line('C-1')->package;
    $c->push('depot', [$c->check('C-1', 'missing')]);
    Carbon::setTestNow(now()->addHour());
    $second = Reception::create([
        'organization_id' => $c->org->id, 'customer_id' => Customer::where('code', 'ikea')->sole()->id, 'depot_id' => $c->depot->id, 'external_number' => 'REPRISE', 'status' => 'expected',
    ]);
    ReceptionPackage::create(['reception_id' => $second->id, 'package_id' => $package->id]);

    [$result] = $c->push('depot', [$c->prepare('C-1')]);

    expect($result['result'])->toBe('conflict');
});
