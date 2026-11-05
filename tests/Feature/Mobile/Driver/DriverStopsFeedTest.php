<?php

use App\Modules\Addresses\Models\Address;
use App\Modules\Orders\Models\OrderService;
use App\Modules\Orders\Models\OrderServiceContact;
use App\Modules\Tours\Models\TourStop;
use Tests\Support\DriverLoading;
use Tests\Support\MobileUsers;

/**
 * Les arrêts des tournées du chauffeur : ordre, adresse, créneau, instructions,
 * services et contacts utiles (nom, téléphone) — rien de plus.
 */
beforeEach(function (): void {
    $this->seed();
    $this->s = DriverLoading::scenario();
    $this->stop = TourStop::where('tour_id', $this->s->tour->id)->sole();
    $this->stop->address->update(['name' => 'Mme Dupont', 'address_line_1' => 'Rue du Lac 4', 'postal_code' => '1003', 'city' => 'Lausanne', 'instructions' => 'Code 1234']);
    $service = OrderService::whereHas('tourStopServices', fn ($q) => $q->where('tour_stop_id', $this->stop->id))->sole();
    $service->update(['instructions' => 'Monter au 3e']);
    OrderServiceContact::create(['order_service_id' => $service->id, 'first_name_snapshot' => 'Anne', 'last_name_snapshot' => 'Dupont', 'mobile_snapshot' => '+41 79 000 00 00', 'email_snapshot' => 'anne@example.test', 'is_primary' => true]);
    $this->get = fn (string $url) => $this->withHeaders(MobileUsers::headers($this, 'chauffeur@depot.test'))->getJson('/api/v1/mobile/'.$url);
});

it('sert les arrêts du chauffeur avec adresse, instructions, services et contacts utiles', function (): void {
    $stops = collect(($this->get)('sync/bootstrap?scope=driver')->assertOk()->json('entities.tourStops'));
    $stop = $stops->sole();

    expect($stop)->toMatchArray(['id' => $this->stop->id, 'tourId' => $this->s->tour->id, 'status' => 'pending', 'can' => ['arrive' => true, 'complete' => false, 'skip' => true]])
        ->and($stop['address'])->toMatchArray(['name' => 'Mme Dupont', 'line1' => 'Rue du Lac 4', 'postalCode' => '1003', 'city' => 'Lausanne', 'instructions' => 'Code 1234'])
        ->and($stop['services'][0]['instructions'])->toBe('Monter au 3e')
        ->and($stop['services'][0]['contacts'])->toHaveCount(1)
        ->and($stop['services'][0]['contacts'][0])->toMatchArray(['name' => 'Anne Dupont', 'phone' => '+41 79 000 00 00'])
        ->and(array_keys($stop['services'][0]['contacts'][0]))->toBe(['name', 'phone', 'role', 'primary'])
        ->and($stop['services'][0]['order'])->toHaveKeys(['id', 'number', 'customer', 'remark'])
        ->and(json_encode($stop))->not->toContain('anne@example.test');
});

it('ne sert pas les arrêts de la tournée d’un autre chauffeur', function (): void {
    $stops = collect(($this->get)('sync/bootstrap?scope=driver')->json('entities.tourStops'));

    expect($stops->pluck('tourId')->unique()->all())->toBe([$this->s->tour->id])
        ->and(Address::count())->toBeGreaterThan(1);
});
