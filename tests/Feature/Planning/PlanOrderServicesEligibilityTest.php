<?php

use App\Modules\Addresses\Models\Address;
use App\Modules\Addresses\Models\EntityAddress;
use App\Modules\Agencies\Models\Agency;
use App\Modules\Agencies\Models\Depot;
use App\Modules\Orders\Models\Order;
use App\Modules\Orders\Models\OrderService;
use App\Modules\Orders\Models\Service;
use App\Modules\Resources\Support\SystemQualifications;
use Tests\Support\EligibilityFixtures as F;

/**
 * Le planificateur applique aussi les exigences des prestations : un service
 * que la tournée ne peut pas rendre n'y entre pas, il est rendu parmi les refus
 * avec ce qui manque, et le reste de la commande est planifié.
 */
beforeEach(function (): void {
    $this->seed();
    $this->user = authUser();
    $this->organization = authOrganization();
    $this->vehicle = F::vehicle($this->organization);
    $this->tour = F::tour($this->organization, ['vehicle_id' => $this->vehicle->id, 'status' => 'draft']);
    $this->tailLift = F::qualification($this->organization, SystemQualifications::TAIL_LIFT);
    $this->heavy = F::service($this->organization, 'Livraison lourde');
    F::require($this->heavy, $this->tailLift, minValue: 500);

    $order = Order::factory()->forOrganization($this->organization)->create();
    $address = Address::factory()->create();
    $this->orderService = fn (string $serviceId): OrderService => OrderService::factory()->create([
        'order_id' => $order->id, 'service_id' => $serviceId, 'address_id' => $address->id, 'status' => 'ready_to_plan',
    ]);
    $this->plan = fn (array $ids) => $this->actingAs($this->user, 'sanctum')
        ->withHeaders(['X-Organization-Id' => $this->organization->id])
        ->postJson("/api/v1/tours/{$this->tour->id}/plan", ['orderServiceIds' => $ids]);
});

it('leaves an ineligible service unplanned with what is missing, and plans the rest', function (): void {
    $heavy = ($this->orderService)($this->heavy->id);
    $free = ($this->orderService)(F::service($this->organization, 'Retrait')->id);

    ($this->plan)([$heavy->id, $free->id])->assertOk()
        ->assertJsonPath('data.planned', [$free->id])
        ->assertJsonPath('data.rejected', [[
            'orderServiceId' => $heavy->id,
            'reason' => 'missing_qualification',
            'missing' => [['qualificationCode' => 'tail_lift', 'name' => 'Hayon élévateur', 'reason' => 'absent']],
        ]]);

    $this->assertDatabaseMissing('tour_stop_services', ['order_service_id' => $heavy->id]);
    expect($heavy->fresh()->status->value)->toBe('ready_to_plan');
});

it('plans the service when the tour has the required tail lift', function (): void {
    F::grant($this->vehicle, $this->tailLift, ['value' => 750]);
    $heavy = ($this->orderService)($this->heavy->id);

    ($this->plan)([$heavy->id])->assertOk()->assertJsonPath('data.planned', [$heavy->id])->assertJsonPath('data.rejected', []);
});

it('refuses the whole order when the loading to create is not eligible', function (): void {
    $agency = Agency::factory()->create(['organization_id' => $this->organization->id]);
    $depot = Depot::factory()->create(['agency_id' => $agency->id]);
    EntityAddress::create([
        'organization_id' => $this->organization->id, 'address_id' => Address::factory()->create()->id,
        'entity_type' => 'depot', 'entity_id' => $depot->id, 'address_type' => 'operations', 'is_default' => true,
    ]);
    $loading = Service::factory()->forOrganization($this->organization)->create(['code' => 'LOAD']);
    F::require($loading, $this->tailLift, minValue: 500);
    $this->organization->forceFill(['settings' => ['planning' => [
        'autoCreateLoadingService' => true, 'loadingServiceCodes' => ['LOAD'],
    ]]])->save();
    $this->tour->update(['agency_id' => $agency->id, 'depot_id' => $depot->id]);
    $free = ($this->orderService)(F::service($this->organization, 'Retrait')->id);

    ($this->plan)([$free->id])->assertOk()
        ->assertJsonPath('data.planned', [])
        ->assertJsonPath('data.rejected.0.orderServiceId', $free->id)
        ->assertJsonPath('data.rejected.0.reason', 'missing_qualification')
        ->assertJsonPath('data.rejected.0.missing.0.qualificationCode', 'tail_lift');

    expect(OrderService::where('order_id', $free->order_id)->where('service_id', $loading->id)->exists())->toBeFalse();
});
