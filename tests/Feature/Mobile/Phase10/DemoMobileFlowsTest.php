<?php

use App\Modules\Agencies\Models\Depot;
use App\Modules\Drivers\Models\Driver;
use App\Modules\Orders\Models\OrderServicePackage;
use App\Modules\Packages\Models\Package;
use App\Modules\Tours\Models\Tour;
use Database\Seeders\DemoMobileSeeder;
use Illuminate\Support\Str;
use Tests\Support\Mobile\DemoDevices;

/**
 * Les gestes des parcours Maestro, sur les données semées et dans l'ordre documenté (`docs/mobile/tests-terrain.md`),
 * envoyés à l'API. **Ce test ne déroule aucun écran** : il prouve seulement que le serveur accepte ce que ces parcours
 * feront faire à l'application. Les parcours eux-mêmes n'ont jamais été exécutés.
 */
beforeEach(function (): void {
    $this->seed();
    $this->seed(DemoMobileSeeder::class);
    $this->d = new DemoDevices($this);
    $this->depotScope = 'depot:'.Depot::where('code', DemoMobileSeeder::DEPOT_CODE)->value('id');
    $this->accepted = static function (array $results): void {
        foreach ($results as $result) {
            expect($result['result'])->toBe('accepted', json_encode($result));
        }
    };
    $this->status = static fn (string $barcode): string => OrderServicePackage::whereHas('package', static fn ($package) => $package->where('barcode', $barcode))->whereHas('orderService.tourStopServices.tourStop.tour', static fn ($tour) => $tour->where('tour_number', '!=', 'T-JOUR'))->sole()->status;
});

it('déroule login, réception, rangement et préparation du dépôt', function (): void {
    $d = $this->d;
    $scope = $this->depotScope;
    $reception = collect($d->pull('depot', $scope)['receptions'])->firstWhere('displayNumber', 'IKEA-45879')['id'];
    $check = static fn (array $payload) => $d->operation('reception.package.check', ['receptionId' => $reception, ...$payload], 'T-JOUR');

    ($this->accepted)($d->push('depot', [
        $check(['packageBarcode' => 'B-1', 'presence' => 'received', 'condition' => 'damaged', 'causeCode' => 'crushed', 'comment' => 'Carton enfoncé']),
        $check(['packageBarcode' => 'B-2', 'presence' => 'received', 'condition' => 'intact']),
    ]));
    ($this->accepted)($d->push('depot', array_map(static fn (string $code): array => $d->operation('package.store', ['depotId' => substr($scope, 6), 'packageBarcode' => $code, 'locationBarcode' => 'LOC-A01', 'expectedLocationId' => null], 'T-JOUR'), ['B-1', 'B-2'])));

    $entities = $d->pull('depot', $this->depotScope);
    expect(collect($entities['packages'])->whereIn('barcode', ['B-1', 'B-2'])->pluck('locationCode')->unique()->all())->toBe(['A-01'])
        ->and(collect($entities['tourPackages'])->where('tourId', Tour::where('tour_number', 'T-JOUR')->value('id'))->pluck('locationCode')->unique()->all())->toBe(['A-01']);

    ($this->accepted)($d->push('depot', [
        $d->operation('tour.package.prepare', ['packageBarcode' => 'B-1', 'status' => 'prepared', 'expectedStatus' => 'pending'], 'T-JOUR'),
        $d->operation('tour.package.prepare', ['packageBarcode' => 'B-2', 'status' => 'damaged', 'comment' => 'Carton éventré', 'expectedStatus' => 'pending'], 'T-JOUR'),
    ]));
});

it('déroule la tournée du chauffeur puis le retour au dépôt, avec leur issue attendue', function (): void {
    $d = $this->d;
    $tour = collect($d->pull('driver', 'driver')['tourStops'])->sortBy('sequence')->values();
    [$first, $second] = [$tour[0], $tour[1]];
    [$delivery, $montage] = [$first['services'][0], $second['services'][0]];
    $article = $montage['articles'][0]['orderLineId'];

    // driver-loading : M-2 n'est pas prêt, le chargement est refusé, le départ partiel passe.
    $load = static fn (string $code): array => $d->operation('tour.package.load', ['packageBarcode' => $code]);
    ($this->accepted)($d->push('driver', [$load('M-1'), $load('M-3'), $load('R-2'), $load('M-4')]));
    expect($d->push('driver', [$load('M-2')])[0]['result'])->toBe('conflict');
    ($this->accepted)($d->push('driver', [$d->operation('tour.depart', ['partial' => true, 'reason' => 'M-2 pas prêt'])]));

    // driver-delivery : premier arrêt, un colis livré, un refusé, prestation, preuve, fin d'arrêt ; M-3 reste au camion.
    ($this->accepted)($d->push('driver', [
        $d->operation('tour.stop.arrive', ['stopId' => $first['id']]),
        $d->operation('tour.package.deliver', ['packageBarcode' => 'M-1', 'status' => 'delivered']),
        $d->operation('tour.package.deliver', ['packageBarcode' => 'R-2', 'status' => 'refused', 'reason' => 'Refusé par le client']),
        $d->operation('tour.service.start', ['orderServiceId' => $delivery['id']]),
        $d->operation('tour.service.end', ['orderServiceId' => $delivery['id'], 'items' => []]),
        $d->operation('tour.stop.proof', ['orderServiceId' => $delivery['id'], 'recipientName' => 'Anne Dupont', 'noSignatureReason' => 'Signature sur appareil seulement', 'signerInformed' => true]),
        $d->operation('tour.stop.complete', ['stopId' => $first['id']]),
    ]));

    // driver-service : second arrêt, un article abîmé, une réclamation, fin d'arrêt.
    ($this->accepted)($d->push('driver', [
        $d->operation('tour.stop.arrive', ['stopId' => $second['id']]),
        $d->operation('tour.package.deliver', ['packageBarcode' => 'M-4', 'status' => 'delivered']),
        $d->operation('tour.service.start', ['orderServiceId' => $montage['id']]),
        $d->operation('tour.service.end', ['orderServiceId' => $montage['id'], 'items' => [['orderLineId' => $article, 'done' => 1, 'notDone' => 0, 'missing' => 0, 'damaged' => 1, 'reason' => 'Pied cassé']]]),
        $d->operation('tour.claim.create', ['orderServiceId' => $montage['id'], 'claimType' => 'missing', 'description' => 'Visserie absente']),
        $d->operation('tour.stop.complete', ['stopId' => $second['id']]),
    ]));

    // driver-return, puis driver-complete : le camion n'est pas vide, la clôture passe avec son motif.
    ($this->accepted)($d->push('driver', [
        $d->operation('tour.package.unload', ['packageBarcode' => 'R-2', 'condition' => 'damaged', 'reason' => 'Carton enfoncé']),
        $d->operation('tour.return.submit', ['reason' => 'Colis restants relivrés demain']),
        $d->operation('tour.complete', ['reason' => 'Colis gardé pour demain']),
    ]));
    $served = $d->pull('driver', 'driver');
    expect(($this->status)('R-2'))->toBe('unloaded')->and(($this->status)('M-3'))->toBe('loaded')
        ->and(collect($served['tours'])->firstWhere('number', 'T-MOI')['returnOnly'])->toBeTrue();

    // depot-return : R-2 confirmé abîmé et rangé, M-3 manquant à la clôture : le retour reste servi.
    expect(collect($d->pull('depot', $this->depotScope)['tourReturns'])->firstWhere('tourNumber', 'T-MOI'))->not->toBeNull();
    ($this->accepted)($d->push('depot', [
        $d->operation('depot.return.confirm', ['packageBarcode' => 'R-2', 'condition' => 'damaged', 'reason' => 'Coin enfoncé', 'locationCode' => 'A-01']),
        $d->operation('depot.return.close', ['reason' => 'Colis introuvable au déchargement']),
    ]));
    $return = collect($d->pull('depot', $this->depotScope)['tourReturns'])->firstWhere('tourNumber', 'T-MOI');

    expect(($this->status)('R-2'))->toBe('returned')->and($return)->not->toBeNull()->and($return['lines'])->not->toBeEmpty()
        ->and(Package::where('barcode', 'R-2')->sole()->current_stock_location_id)->not->toBeNull();
});

it('déroule pauses et attente du chauffeur, sans activité semée', function (): void {
    $d = $this->d;
    $ids = ['work' => (string) Str::uuid(), 'break' => (string) Str::uuid(), 'waiting' => (string) Str::uuid()];
    $op = static fn (string $type, array $payload): array => [
        'operationId' => (string) Str::uuid(), 'type' => $type, 'dependsOn' => [], 'entityVersion' => null,
        'target' => ['type' => 'driver_activity'], 'occurredAtDevice' => now()->toIso8601String(), 'payload' => $payload,
    ];
    ($this->accepted)($d->push('driver', [
        $op('driver.activity.start', ['activityId' => $ids['work'], 'type' => 'work']), $op('driver.activity.start', ['activityId' => $ids['break'], 'type' => 'break']),
        $op('driver.activity.end', ['activityId' => $ids['break']]), $op('driver.activity.start', ['activityId' => $ids['waiting'], 'type' => 'waiting']),
        $op('driver.activity.end', ['activityId' => $ids['waiting']]), $op('driver.activity.end', ['activityId' => $ids['work']]),
    ]));

    expect($d->pull('driver', 'driver')['driverActivities'])->toHaveCount(3);
});

it('déroule la restitution du colis repris : sans rouvrir la tournée, puis confirmée au dépôt', function (): void {
    $d = $this->d;

    ($this->accepted)($d->push('driver', [$d->operation('tour.package.restitute', ['packageBarcode' => 'X-1', 'condition' => 'ok'], 'T-REPRISE')]));

    $served = $d->pull('driver', 'driver');
    expect(($this->status)('X-1'))->toBe('unloaded')->and($served['truckRestitutions'])->toBe([])
        ->and(collect($served['tours'])->pluck('number')->all())->toBe(['T-MOI'])
        ->and(Tour::where('tour_number', 'T-REPRISE')->value('driver_id'))->toBe(Driver::where('code', 'DEMO-RELAIS')->value('id'))
        ->and(collect($d->pull('depot', $this->depotScope)['tourReturns'])->firstWhere('tourNumber', 'T-REPRISE'))->not->toBeNull();

    ($this->accepted)($d->push('depot', [$d->operation('depot.return.confirm', ['packageBarcode' => 'X-1', 'condition' => 'ok'], 'T-REPRISE')]));
    expect(($this->status)('X-1'))->toBe('returned');
});
