<?php

use App\Modules\Audit\Models\AuditLog;
use App\Modules\Customers\Models\Customer;
use App\Modules\Orders\Models\OrderServicePackage;
use App\Modules\Packages\Models\Package;
use App\Modules\Receptions\Models\Reception;
use App\Modules\Stock\Models\StockLocation;
use Illuminate\Support\Str;
use Tests\Support\MobileTours;
use Tests\Support\MobileUsers;
use Tests\Support\Receptions;

/**
 * Mode de saisie tracé (écart 11) : `entryMode` (douchette, caméra, clavier) dans le
 * constat, le rangement et la préparation, validé et reporté à l'audit. Facultatif :
 * un appareil plus ancien ne l'envoie pas, et l'audit reste ce qu'il était.
 */
beforeEach(function (): void {
    $this->seed();
    $org = authOrganization();
    [, $this->depot] = MobileUsers::depotAgent($org);
    $customer = Customer::factory()->create(['organization_id' => $org->id, 'code' => 'ikea']);
    $this->reception = Receptions::reception($customer, $this->depot, '45879', ['B-1', 'B-2']);
    $this->location = StockLocation::factory()->forDepot($this->depot)->create(['location_code' => 'A-01']);
    $this->headers = MobileUsers::headers($this, 'agent@depot.test');
    $this->op = fn (string $type, array $target, array $payload): array => [
        'operationId' => (string) Str::uuid(), 'type' => $type, 'dependsOn' => [], 'target' => $target, 'payload' => $payload,
    ];
    $this->check = fn (string $barcode, ?string $mode): array => ($this->op)('reception.package.check', ['type' => 'reception', 'id' => $this->reception->id],
        array_filter(['receptionId' => $this->reception->id, 'packageBarcode' => $barcode, 'presence' => 'received', 'condition' => 'intact', 'entryMode' => $mode]));
    $this->push = fn (array $operations): array => $this->withHeaders($this->headers)
        ->postJson('/api/v1/mobile/sync/operations', ['protocol' => 1, 'operations' => $operations])->assertOk()->json('results');
});

it('reporte le mode de saisie du constat à l’audit, et l’omet quand il est absent', function (): void {
    ($this->push)([($this->check)('B-1', 'camera'), ($this->check)('B-2', null)]);

    $audits = AuditLog::where('action', 'reception_package.checked')->orderBy('id')->pluck('new_values');
    expect($audits[0])->toMatchArray(['entryMode' => 'camera'])->and($audits[1])->not->toHaveKey('entryMode');
});

it('refuse un mode de saisie inconnu', function (): void {
    [$result] = ($this->push)([($this->check)('B-1', 'telepathy')]);

    expect($result)->toMatchArray(['result' => 'rejected', 'code' => 'invalid'])->and(array_keys($result['errors']))->toBe(['entryMode'])
        ->and(Reception::sole()->status)->toBe('expected');
});

it('reporte le mode de saisie du rangement et de la préparation', function (): void {
    ($this->push)([($this->check)('B-1', 'scanner')]);
    $package = Package::where('barcode', 'B-1')->sole();
    $tour = MobileTours::tour($this->depot, 'T-JOUR');
    MobileTours::plan($tour, $package->order, [$package]);
    $line = OrderServicePackage::sole();

    $results = ($this->push)([
        ($this->op)('package.store', ['type' => 'package', 'id' => $package->id], [
            'depotId' => $this->depot->id, 'packageId' => $package->id, 'locationId' => $this->location->id, 'expectedLocationId' => null, 'entryMode' => 'manual',
        ]),
        ($this->op)('tour.package.prepare', ['type' => 'tour', 'id' => $tour->id], [
            'tourId' => $tour->id, 'servicePackageId' => $line->id, 'status' => config('mobile.depot.preparation.ready'), 'comment' => null,
            'expectedStatus' => $line->status, 'entryMode' => 'scanner',
        ]),
    ]);

    expect(collect($results)->pluck('result')->all())->toBe(['accepted', 'accepted'])
        ->and(AuditLog::where('action', 'package.stored')->sole()->new_values)->toMatchArray(['locationCode' => 'A-01', 'entryMode' => 'manual'])
        ->and(AuditLog::where('action', 'order_service_package.prepared')->sole()->new_values)->toMatchArray(['entryMode' => 'scanner']);
});
