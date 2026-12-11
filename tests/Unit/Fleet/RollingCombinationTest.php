<?php

use App\Modules\Fleet\Models\Trailer;
use App\Modules\Fleet\Models\Vehicle;
use App\Modules\Fleet\Services\RollingCombination;
use App\Modules\Planning\TomTom\VehicleParameters;

// Sans base : `new` plutôt que la fabrique, qui crée organisation et fournisseur.
function combinationVehicle(array $attributes = []): Vehicle
{
    return new Vehicle([
        'payload_capacity' => 12000, 'volume_capacity' => 40, 'pallet_capacity' => 18,
        'length_m' => '7.00', 'height_m' => '3.50', 'width_m' => '2.40', 'gross_weight_kg' => 19000,
        ...$attributes,
    ]);
}

function combinationTrailer(array $attributes = []): Trailer
{
    return new Trailer([
        'payload_capacity' => 8000, 'volume_capacity' => 30, 'pallet_capacity' => 14,
        'length_m' => '8.00', 'height_m' => '3.90', 'width_m' => '2.55', 'gross_weight_kg' => 10000,
        ...$attributes,
    ]);
}

it('sums the capacities and lengths and keeps the widest and highest', function (): void {
    $spec = RollingCombination::of(combinationVehicle(), [combinationTrailer()]);

    expect($spec->payloadKg)->toBe('20000.000')
        ->and($spec->volumeM3)->toBe('70.0000')
        ->and($spec->pallets)->toBe(32)
        ->and($spec->lengthM)->toBe('15.00')
        ->and($spec->widthM)->toBe('2.55')
        ->and($spec->heightM)->toBe('3.90')
        ->and($spec->grossWeightKg)->toBe(29000);
});

it('gives no total weight when one element has none', function (): void {
    $spec = RollingCombination::of(combinationVehicle(), [combinationTrailer(['gross_weight_kg' => null])]);

    expect($spec->grossWeightKg)->toBeNull()->and($spec->payloadKg)->toBe('20000.000');
});

it('gives no total length when one element has none, but keeps the highest known height', function (): void {
    $spec = RollingCombination::of(combinationVehicle(), [combinationTrailer(['length_m' => null, 'height_m' => null])]);

    expect($spec->lengthM)->toBeNull()->and($spec->heightM)->toBe('3.50');
});

it('is the vehicle alone without trailers', function (): void {
    $spec = RollingCombination::of(combinationVehicle(), []);

    expect($spec->pallets)->toBe(18)->and($spec->lengthM)->toBe('7.00')->and($spec->grossWeightKg)->toBe(19000);
});

it('sends the combination height and weight to TomTom', function (): void {
    $spec = RollingCombination::of(combinationVehicle(), [combinationTrailer()]);

    expect(VehicleParameters::forCombination($spec))
        ->toMatchArray(['vehicleHeight' => '3.90', 'vehicleWeight' => '29000', 'vehicleLength' => '15.00', 'vehicleWidth' => '2.55'])
        ->and(VehicleParameters::forCombination(null))->toBe([]);
});
