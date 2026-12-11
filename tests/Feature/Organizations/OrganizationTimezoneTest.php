<?php

use App\Modules\Claims\Models\Claim;
use App\Modules\CustomerPortal\Models\PublicTrackingLink;
use App\Modules\Customers\Models\Customer;
use App\Modules\DeliveryNotes\Services\DeliveryNoteRenderContext;
use App\Modules\Orders\Models\Order;
use App\Modules\Orders\Models\OrderService;
use App\Modules\Organizations\Models\Organization;
use Database\Seeders\CustomerPortalDemoSeeder;
use Database\Seeders\DemoProviderPortalSeeder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Str;
use Tests\Support\CustomerPortal;
use Tests\Support\CustomerPortalAfterDelivery;
use Tests\Support\CustomerPortalOrders;
use Tests\Support\ProviderPortal;

/**
 * Le fuseau de l'organisation, servi à chaque application ; la valeur par défaut d'une organisation nouvelle, sans toucher à celles
 * qui existent ; le jour métier là où il se lit : un filtre du portail, un bon de livraison.
 */
beforeEach(function (): void {
    $this->seed();
    $this->user = authUser();
});

afterEach(function (): void {
    Carbon::setTestNow();
});

it('crée une organisation à Casablanca par défaut, au choix sinon, et refuse un fuseau inconnu', function (): void {
    $admin = makePlatformAdmin($this->user);
    $create = fn (array $body) => $this->actingAs($admin, 'sanctum')->postJson('/api/v1/organizations', ['code' => 'org-'.Str::lower(Str::random(6)), 'name' => 'Org', ...$body]);

    $create([])->assertCreated()->assertJsonPath('data.timezone', 'Africa/Casablanca');
    $create(['timezone' => 'Europe/Paris'])->assertCreated()->assertJsonPath('data.timezone', 'Europe/Paris');
    $create(['timezone' => 'Mars/Olympus'])->assertUnprocessable()->assertJsonValidationErrors('timezone');
});

it('ne change pas silencieusement une organisation existante', function (): void {
    $org = Organization::factory()->create(['timezone' => 'Europe/Paris']);

    $org->update(['name' => 'Autre nom']);

    expect($org->fresh()->timezone)->toBe('Europe/Paris');
});

it('sert le fuseau au back-office, par appartenance', function (): void {
    $organization = authOrganization();
    $organization->forceFill(['timezone' => 'America/New_York'])->save();

    $this->actingAs($this->user, 'sanctum')->getJson('/api/v1/auth/me')->assertOk()
        ->assertJsonPath('data.user.organizations.0.timezone', 'America/New_York');
});

it('sert le fuseau du transporteur au portail client, et au suivi public', function (): void {
    $this->seed(CustomerPortalDemoSeeder::class);
    $customer = CustomerPortal::customer('ikea');
    Organization::whereKey($customer->organization_id)->update(['timezone' => 'Africa/Casablanca']);

    $this->withHeaders(CustomerPortal::headers('admin@ikea.test'))->getJson('/api/v1/customer/auth/me')->assertOk()
        ->assertJsonPath('data.carrier.timezone', 'Africa/Casablanca');

    $token = Str::random(PublicTrackingLink::TOKEN_LENGTH);
    PublicTrackingLink::create(['order_id' => CustomerPortalOrders::order('ikea')->id, 'token_hash' => PublicTrackingLink::hashToken($token), 'is_active' => true, 'expires_at' => now()->addDay()]);
    $this->getJson("/api/v1/public/tracking/{$token}")->assertOk()->assertJsonPath('data.organization.timezone', 'Africa/Casablanca');
});

it('sert le fuseau du transporteur au portail fournisseur', function (): void {
    $this->seed(DemoProviderPortalSeeder::class);
    $member = ProviderPortal::member('admin@transports-alpha.test');
    Organization::whereKey($member->provider->organization_id)->update(['timezone' => 'Africa/Casablanca']);

    $this->withHeaders(ProviderPortal::headers('admin@transports-alpha.test'))->getJson('/api/v1/provider/auth/me')->assertOk()
        ->assertJsonPath('data.carrier.timezone', 'Africa/Casablanca');
});

it('filtre les réclamations du portail sur le jour de l’organisation', function (): void {
    $this->seed(CustomerPortalDemoSeeder::class);
    $customer = CustomerPortal::customer('ikea');
    Organization::whereKey($customer->organization_id)->update(['timezone' => 'Africa/Casablanca']);
    $claim = CustomerPortalAfterDelivery::claim('ikea');
    // 00:30 le 2 juillet à Casablanca, encore le 1er en UTC.
    Claim::whereKey($claim->id)->update(['created_at' => '2026-07-01 23:30:00']);
    $on = fn (string $day) => collect($this->withHeaders(CustomerPortal::headers('admin@ikea.test'))->getJson("/api/v1/customer/claims?createdFrom={$day}&createdTo={$day}")->assertOk()->json('data'))->pluck('id');

    expect($on('2026-07-02'))->toContain($claim->id)->and($on('2026-07-01'))->not->toContain($claim->id);
});

it('date le bon de livraison à l’heure de l’organisation', function (): void {
    Carbon::setTestNow('2026-07-01 23:30:00');
    $organization = authOrganization();
    $organization->forceFill(['timezone' => 'Africa/Casablanca'])->save();
    $customer = Customer::factory()->create(['organization_id' => $organization->id]);
    $order = Order::factory()->create(['organization_id' => $organization->id, 'customer_id' => $customer->id]);
    $service = OrderService::factory()->forOrder($order)->create();

    $note = app(DeliveryNoteRenderContext::class)->build($service, 'BL-TZ')['deliveryNote'];

    expect($note['issuedAt'])->toBe('2026-07-02')->and($note['issuedAtTime'])->toBe('00:30');
});
