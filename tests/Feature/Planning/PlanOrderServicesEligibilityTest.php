<?php

use App\Modules\Addresses\Models\Address;
use App\Modules\Orders\Models\Order;
use App\Modules\Orders\Models\OrderService;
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
