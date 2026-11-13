<?php

use App\Modules\Exports\Models\ExportJob;
use App\Modules\Integrations\Models\CustomerApiConfiguration;
use App\Modules\Orders\Enums\OrderServiceStatus;
use App\Modules\Orders\Models\Order;
use App\Shared\Support\Secret;
use Database\Seeders\CustomerPortalDemoSeeder;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Http;
use Tests\Support\CustomerIntegrations;
use Tests\Support\CustomerPortal;

it('reçoit une commande client avec un colis lié et transmet les statuts au partenaire', function (): void {
    $this->seed();
    $this->seed(CustomerPortalDemoSeeder::class);
    CustomerIntegrations::offlineDns();
    Http::preventStrayRequests();
    Http::fake(['partner.example.com/tricolis/status' => Http::response('', 202)]);

    $configuration = CustomerIntegrations::import('ikea', 'json', [
        'source_type' => 'rest_push',
        'validation_rules' => ['@actorUserId' => authUser()->id],
    ]);
    $mapping = $configuration->mapping;
    $mapping['packages'] = [['@each' => 'packages', 'key' => 'key', 'reference' => 'reference', 'barcode' => 'barcode']];
    $mapping['services'][0]['packages'] = [['packageKey' => ['@value' => 'P1']]];
    $configuration->update(['mapping' => $mapping]);

    $key = Str::random(64);
    $api = CustomerApiConfiguration::factory()->forCustomer($configuration->customer)->create([
        'api_key_hash' => hash('sha256', $key),
        'permissions' => ['orders.view'],
        'is_active' => true,
    ]);
    $url = '/api/v1/client/orders';
    $headers = ['X-Api-Key' => $key];
    $payload = [
        'configurationId' => $configuration->id,
        'order' => CustomerIntegrations::apiOrder('ERP-PUSH-1') + [
            'packages' => [['key' => 'P1', 'reference' => 'ERP-P1', 'barcode' => 'ERP-PUSH-1-P1']],
        ],
    ];

    $this->postJson($url, $payload)->assertUnauthorized();
    $this->postJson($url, $payload, $headers)->assertForbidden();
    $api->update(['permissions' => ['orders.create', 'orders.view']]);
    $otherConfiguration = CustomerIntegrations::import('qoqa', 'json', ['source_type' => 'rest_push']);
    $this->postJson($url, [...$payload, 'configurationId' => $otherConfiguration->id], $headers)->assertNotFound();
    $this->postJson($url, [...$payload, 'order' => ['reference' => 'INVALID']], $headers)->assertUnprocessable();

    $orderId = $this->postJson($url, $payload, $headers)
        ->assertCreated()->assertJsonPath('data.status', 'created')->json('data.orderId');
    $this->postJson($url, $payload, $headers)->assertOk()
        ->assertJsonPath('data.status', 'skipped_duplicate')->assertJsonPath('data.orderId', $orderId);

    $order = Order::where('external_reference', 'ERP-PUSH-1')->sole();
    $package = $order->packages()->sole();
    $service = $order->orderServices()->sole();
    $link = $service->servicePackages()->sole();
    expect($order->id)->toBe($orderId)
        ->and($link->package_id)->toBe($package->id);
    $this->getJson("$url/$orderId", $headers)->assertOk()
        ->assertJsonPath('data.packages.0.barcode', 'ERP-PUSH-1-P1');

    CustomerIntegrations::statusPush($configuration->customer, ['includePackages' => true], [
        'encrypted_password' => Secret::encrypt('jeton-webhook-test'),
    ]);
    CustomerIntegrations::statusPush(CustomerPortal::customer('qoqa'));
    $service->update(['status' => OrderServiceStatus::PLANNED]);
    $package->update(['status' => 'delivered']);
    $link->update(['status' => 'loaded']);

    Http::assertSent(static fn (Request $request): bool => $request->method() === 'POST'
        && $request->url() === 'https://partner.example.com/tricolis/status'
        && $request->hasHeader('Authorization', 'Bearer jeton-webhook-test')
        && $request['externalReference'] === 'ERP-PUSH-1'
        && $request['services'][0]['status'] === 'planned'
        && $request['packages'][0]['barcode'] === 'ERP-PUSH-1-P1'
        && ! array_key_exists('id', $request->data())
        && ! array_key_exists('customerId', $request->data())
        && ! array_key_exists('address', $request->data()));
    Http::assertSent(static fn (Request $request): bool => $request['packages'][0]['status'] === 'delivered');
    Http::assertSent(static fn (Request $request): bool => $request['services'][0]['packages'][0]['status'] === 'loaded');
    expect(ExportJob::where('entity_id', $orderId)->distinct()->pluck('status')->all())->toBe(['sent']);
});
