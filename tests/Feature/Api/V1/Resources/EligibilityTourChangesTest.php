<?php

use App\Modules\Addresses\Models\Address;
use App\Modules\Addresses\Models\EntityAddress;
use App\Modules\Resources\Support\SystemQualifications;
use App\Modules\Tours\Models\TourStop;
use App\Shared\Database\MorphMap;
use Tests\Support\EligibilityFixtures as F;

/**
 * Une modification de la tournée est jugée sur l'état d'après : retirer ce qui
 * portait une aptitude exigée est refusé en 422 sur le champ modifié, et rien
 * n'est écrit.
 */
beforeEach(function (): void {
    $this->seed();
    $this->user = authUser();
    $this->organization = authOrganization();
    $this->api = fn (string $method, string $uri, array $data = []) => $this->actingAs($this->user, 'sanctum')
        ->withHeaders(['X-Organization-Id' => $this->organization->id])->json($method, "/api/v1/{$uri}", $data);
    $this->vehicle = F::vehicle($this->organization);
    $this->tour = F::tour($this->organization, ['vehicle_id' => $this->vehicle->id]);
    $this->tailLift = F::qualification($this->organization, SystemQualifications::TAIL_LIFT);
    $this->delivery = F::service($this->organization, 'Livraison lourde');
    F::require($this->delivery, $this->tailLift, minValue: 500);
});

it('refuses a vehicle without tail lift on PATCH and keeps the old one', function (): void {
    F::grant($this->vehicle, $this->tailLift, ['value' => 750]);
    F::plan($this->tour, $this->delivery, 'SRV-42');
    $bare = F::vehicle($this->organization);

    ($this->api)('PATCH', "tours/{$this->tour->id}", ['vehicleId' => $bare->id])->assertStatus(422)
        ->assertJsonValidationErrors(['vehicleId' => 'Prestation SRV-42 : exige Hayon élévateur (absent de la tournée).']);

    expect($this->tour->fresh()->vehicle_id)->toBe($this->vehicle->id);
});

it('accepts a replacement vehicle that has the tail lift', function (): void {
    F::plan($this->tour, $this->delivery);
    $equipped = F::vehicle($this->organization);
    F::grant($equipped, $this->tailLift, ['value' => 750]);

    ($this->api)('PATCH', "tours/{$this->tour->id}", ['vehicleId' => $equipped->id])->assertOk();
});

it('refuses moving the tour to a date where the tail lift is no longer valid', function (): void {
    F::grant($this->vehicle, $this->tailLift, ['value' => 750, 'valid_to' => F::TOUR_DATE]);
    F::plan($this->tour, $this->delivery);

    ($this->api)('PATCH', "tours/{$this->tour->id}", ['tourDate' => '2026-12-16'])->assertStatus(422)
        ->assertJsonValidationErrors('tourDate');
    expect($this->tour->fresh()->tour_date->toDateString())->toBe(F::TOUR_DATE);
});

it('refuses detaching the trailer that carries the tail lift', function (): void {
    $trailer = F::trailer($this->organization, $this->tour);
    F::grant($trailer, $this->tailLift, ['value' => 750]);
    F::plan($this->tour, $this->delivery);

    ($this->api)('DELETE', "tours/{$this->tour->id}/trailers/{$trailer->id}")->assertStatus(422)
        ->assertJsonValidationErrors('trailerId');
    $this->assertDatabaseHas('tour_trailers', ['tour_id' => $this->tour->id, 'trailer_id' => $trailer->id]);
});

it('detaches a trailer when the vehicle still has the tail lift', function (): void {
    $trailer = F::trailer($this->organization, $this->tour);
    F::grant($trailer, $this->tailLift, ['value' => 750]);
    F::grant($this->vehicle, $this->tailLift, ['value' => 600]);
    F::plan($this->tour, $this->delivery);

    ($this->api)('DELETE', "tours/{$this->tour->id}/trailers/{$trailer->id}")->assertNoContent();
});

it('refuses unloading the equipment that carries the tail lift', function (): void {
    $equipment = F::equipment($this->organization, $this->tour);
    F::grant($equipment, $this->tailLift, ['value' => 750]);
    F::plan($this->tour, $this->delivery);

    ($this->api)('DELETE', "tours/{$this->tour->id}/handling-equipment/{$equipment->id}")->assertStatus(422)
        ->assertJsonValidationErrors('handlingEquipmentId');
    $this->assertDatabaseHas('tour_handling_equipment', ['tour_id' => $this->tour->id, 'handling_equipment_id' => $equipment->id]);
});

it('refuses removing the crew member who holds the required skill', function (): void {
    $assembly = F::skill($this->organization);
    $service = F::service($this->organization, 'Montage');
    F::require($service, $assembly, minLevel: 2);
    F::plan($this->tour, $service, 'SRV-50');
    $helper = F::person($this->organization, helper: true);
    F::crew($this->tour, $helper);
    F::grant($helper, $assembly, ['level' => 2]);

    ($this->api)('DELETE', "tours/{$this->tour->id}/crew/{$helper->id}")->assertStatus(422)
        ->assertJsonValidationErrors(['driverId' => 'Prestation SRV-50 : exige Montage (absent de la tournée).']);
    $this->assertDatabaseHas('tour_crew_members', ['tour_id' => $this->tour->id, 'driver_id' => $helper->id]);
});

it('refuses assigning an ineligible service to a stop', function (): void {
    $order = F::plan(F::tour($this->organization), $this->delivery, 'SRV-77');
    $stop = TourStop::factory()->forTour($this->tour)->atSequence(9)->create();

    ($this->api)('POST', "tours/{$this->tour->id}/stops/{$stop->id}/services", [
        'orderServiceId' => $order->id, 'sequenceWithinStop' => 1, 'status' => 'planned',
    ])->assertStatus(422)->assertJsonValidationErrors(['orderServiceId' => 'Prestation SRV-77 : exige Hayon élévateur (absent de la tournée).']);

    $this->assertDatabaseMissing('tour_stop_services', ['tour_stop_id' => $stop->id]);
});

it('assigns an eligible service to a stop', function (): void {
    F::grant($this->vehicle, $this->tailLift, ['value' => 500]);
    $order = F::plan(F::tour($this->organization), $this->delivery);
    $stop = TourStop::factory()->forTour($this->tour)->atSequence(9)->create();

    ($this->api)('POST', "tours/{$this->tour->id}/stops/{$stop->id}/services", [
        'orderServiceId' => $order->id, 'sequenceWithinStop' => 1, 'status' => 'planned',
    ])->assertCreated();
});

it('refuses creating a stop with an ineligible service and writes nothing', function (): void {
    $address = Address::factory()->create();
    EntityAddress::create([
        'organization_id' => $this->organization->id, 'address_id' => $address->id,
        'entity_type' => MorphMap::ORGANIZATION, 'entity_id' => $this->organization->id,
    ]);
    $order = F::plan(F::tour($this->organization), $this->delivery, 'SRV-78');

    ($this->api)('POST', "tours/{$this->tour->id}/stops", [
        'addressId' => $address->id, 'sequence' => 1, 'status' => 'pending',
        'services' => [['orderServiceId' => $order->id, 'sequenceWithinStop' => 1, 'status' => 'planned']],
    ])->assertStatus(422)->assertJsonValidationErrors(['services.0.orderServiceId' => 'Prestation SRV-78 : exige Hayon élévateur (absent de la tournée).']);

    $this->assertDatabaseMissing('tour_stops', ['tour_id' => $this->tour->id]);
});

it('refuses reactivating an inactive assignment of an ineligible service', function (): void {
    $order = F::plan($this->tour, $this->delivery, 'SRV-80', ['is_active_assignment' => false]);
    $line = $order->tourStopServices()->sole();

    ($this->api)('PATCH', "tours/{$this->tour->id}/stops/{$line->tour_stop_id}/services/{$line->id}", ['isActiveAssignment' => true])
        ->assertStatus(422)->assertJsonValidationErrors(['isActiveAssignment' => 'Prestation SRV-80 : exige Hayon élévateur (absent de la tournée).']);
    expect($line->fresh()->is_active_assignment)->toBeFalse();
});

it('does not let a finished service block a detach', function (string $what): void {
    $trailer = F::trailer($this->organization, $this->tour);
    F::grant($trailer, $this->tailLift, ['value' => 750]);
    $order = F::plan($this->tour, $this->delivery, line: $what === 'line' ? ['status' => 'done'] : []);
    if ($what === 'service') {
        $order->forceFill(['status' => 'completed'])->save();
    }

    ($this->api)('DELETE', "tours/{$this->tour->id}/trailers/{$trailer->id}")->assertNoContent();
})->with(['line', 'service']);

it('refuses a PATCH driverId that loses a required skill, on driverId', function (): void {
    $assembly = F::skill($this->organization);
    $service = F::service($this->organization, 'Montage');
    F::require($service, $assembly, minLevel: 1);
    $driver = F::person($this->organization);
    F::grant($driver, $assembly, ['level' => 1]);
    $this->tour->update(['driver_id' => $driver->id]);
    F::plan($this->tour, $service, 'SRV-81');

    ($this->api)('PATCH', "tours/{$this->tour->id}", ['driverId' => F::person($this->organization)->id])->assertStatus(422)
        ->assertJsonValidationErrors(['driverId' => 'Prestation SRV-81 : exige Montage (absent de la tournée).']);
    expect($this->tour->fresh()->driver_id)->toBe($driver->id);
});
