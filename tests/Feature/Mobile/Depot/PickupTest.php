<?php

use App\Modules\Audit\Models\AuditLog;
use App\Modules\Customers\Models\Customer;
use App\Modules\DepotFlows\Models\DepotPickup;
use App\Modules\Identity\Models\Permission;
use App\Modules\Identity\Models\Role;
use App\Modules\Identity\Models\RolePermission;
use App\Modules\Mobile\Sync\DepotStock;
use App\Modules\Orders\Models\OrderService;
use App\Modules\Orders\Models\OrderServicePackage;
use App\Modules\Orders\Models\Service;
use App\Modules\Packages\Models\Package;
use App\Modules\Pallets\Models\DepotMovement;
use App\Modules\ProofOfDelivery\Models\ProofOfDelivery;
use App\Modules\Receptions\Models\ReceptionPackage;
use App\Modules\Stock\Models\StockLocation;
use Database\Seeders\RoleSeeder;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\Support\MobileUsers;
use Tests\Support\Receptions;

/**
 * Retrait client au dépôt (objectif 4) : services d'un code « retrait » attendus au dépôt, remise hors ligne
 * (bénéficiaire, pièce réduite, signature, photos), complète ou partielle, sans tournée, rejouée sans doublon.
 */
beforeEach(function (): void {
    Storage::fake('local');
    $this->seed();
    config(['depot.pickup.service_codes' => ['RETRAIT']]);
    $this->org = authOrganization();
    [, $this->depot] = MobileUsers::depotAgent($this->org);
    $customer = Customer::factory()->create(['organization_id' => $this->org->id, 'code' => 'ikea']);
    $reception = Receptions::reception($customer, $this->depot, '45879', ['B-1', 'B-2']);
    $location = StockLocation::create(['depot_id' => $this->depot->id, 'location_code' => 'R-01', 'barcode' => 'R-01', 'status' => 'active']);
    Package::query()->update(['current_stock_location_id' => $location->id]);
    $catalog = Service::factory()->create(['organization_id' => $this->org->id, 'code' => 'RETRAIT', 'name' => 'Retrait au dépôt']);
    $order = $reception->packages()->first()?->order ?? Package::first()->order;
    $this->service = OrderService::factory()->create(['order_id' => $order->id, 'service_id' => $catalog->id, 'status' => 'planned']);
    foreach (Package::whereIn('barcode', ['B-1', 'B-2'])->orderBy('barcode')->get() as $package) {
        OrderServicePackage::create(['order_service_id' => $this->service->id, 'package_id' => $package->id, 'status' => 'pending']);
    }
    $this->line = fn (string $barcode): string => OrderServicePackage::whereHas('package', static fn ($q) => $q->where('barcode', $barcode))->value('id');
    $this->headers = MobileUsers::headers($this, 'agent@depot.test');
    $this->media = function (): string {
        $file = UploadedFile::fake()->image('signature.png', random_int(20, 90), 32);
        $sha = hash_file('sha256', $file->getRealPath());
        $this->withHeaders($this->headers + ['Accept' => 'application/json'])->post('/api/v1/mobile/sync/media', ['file' => $file, 'sha256' => $sha, 'operationId' => (string) Str::uuid()])->assertCreated();

        return $sha;
    };
    $this->id = (string) Str::ulid();
    $this->at = now()->subHour()->startOfMinute();
    $this->handOver = fn (array $extra = []): array => $this->withHeaders($this->headers)->postJson('/api/v1/mobile/sync/operations', ['protocol' => 1, 'operations' => [[
        'operationId' => (string) Str::uuid(), 'type' => 'depot.pickup.handover', 'dependsOn' => [], 'entityVersion' => null,
        'target' => ['type' => 'depot_pickup', 'id' => $this->id], 'occurredAtDevice' => $this->at->copy()->setTimezone('Europe/Zurich')->toIso8601String(),
        'payload' => ['pickupId' => $this->id, 'depotId' => $this->depot->id, 'orderServiceId' => $this->service->id, 'recipientName' => 'Anne Dupont',
            'recipientRole' => 'customer', 'identityType' => 'id_card', 'identityLast4' => '4821', 'handed' => [($this->line)('B-1'), ($this->line)('B-2')], ...$extra],
    ]]])->assertOk()->json('results.0');
});

it('sert le retrait attendu au dépôt, avec ses colis présents et leur emplacement', function (): void {
    $rows = $this->withHeaders($this->headers)->getJson("/api/v1/mobile/sync/bootstrap?scope=depot:{$this->depot->id}")->assertOk()->json('entities.depotPickups');

    expect($rows)->toHaveCount(1)->and($rows[0]['id'])->toBe($this->service->id)
        ->and(collect($rows[0]['packages'])->pluck('atDepot')->all())->toBe([true, true])
        ->and(collect($rows[0]['packages'])->pluck('locationCode')->unique()->all())->toBe(['R-01']);
});

it('remet tout : preuve sans arrêt, colis livrés et sortis du stock, mouvements, rejoué sans doublon', function (): void {
    $payload = ['signatureSha256' => ($this->media)(), 'photoSha256s' => [($this->media)()]];
    $first = ($this->handOver)($payload);
    $again = ($this->handOver)($payload);
    $proof = ProofOfDelivery::sole();
    $pickup = DepotPickup::sole();

    expect($first['result'])->toBe('accepted')->and($first['data']['status'])->toBe('complete')->and($again['result'])->toBe('accepted')
        ->and($proof->tour_stop_id)->toBeNull()->and($proof->recipient_name)->toBe('Anne Dupont')->and($proof->signature_document_id)->not->toBeNull()
        ->and($pickup->identity_last4)->toBe('4821')->and($pickup->picked_up_at->toIso8601String())->toBe($this->at->copy()->utc()->toIso8601String())
        ->and(OrderServicePackage::pluck('status')->unique()->all())->toBe(['delivered'])
        ->and(app(DepotStock::class)->atDepot($this->org->id, $this->depot->id)->count())->toBe(0)
        ->and(DepotMovement::where('kind', DepotMovement::PACKAGE_PICKED_UP)->count())->toBe(2)
        ->and(AuditLog::where('action', 'depot_pickup.recorded')->count())->toBe(1)
        ->and(AuditLog::where('action', 'depot_pickup.recorded')->sole()->new_values)->not->toHaveKey('identityLast4')
        ->and($first['data']['serviceClosed'])->toBe($this->service->fresh()->status?->value === 'completed');
});

it('remise partielle : motif exigé, le colis manquant reste attendu', function (): void {
    $signature = ($this->media)();
    $refused = ($this->handOver)(['signatureSha256' => $signature, 'handed' => [($this->line)('B-1')]]);
    $partial = ($this->handOver)(['signatureSha256' => $signature, 'handed' => [($this->line)('B-1')], 'missingReason' => 'Colis B-2 introuvable au rayon']);
    $rows = $this->withHeaders($this->headers)->getJson("/api/v1/mobile/sync/bootstrap?scope=depot:{$this->depot->id}")->json('entities.depotPickups');

    expect($refused)->toMatchArray(['result' => 'rejected', 'code' => 'invalid'])
        ->and($partial['data'])->toMatchArray(['status' => 'partial', 'handed' => 1, 'missing' => 1, 'serviceClosed' => false])
        ->and(collect($rows[0]['packages'])->firstWhere('barcode', 'B-2')['handedOver'])->toBeFalse()
        ->and(collect($rows[0]['packages'])->firstWhere('barcode', 'B-1')['handedOver'])->toBeTrue();
});

it('refuse : pièce au-delà de 4 caractères, colis absent du stock, service non « retrait », sans droit', function (): void {
    $signature = ($this->media)();
    $longId = ($this->handOver)(['signatureSha256' => $signature, 'identityLast4' => '123456789']);
    Package::where('barcode', 'B-2')->update(['current_stock_location_id' => null]);
    ReceptionPackage::query()->delete();
    $absent = ($this->handOver)(['signatureSha256' => $signature]);
    config(['depot.pickup.service_codes' => ['AUTRE']]);
    $notPickup = ($this->handOver)(['signatureSha256' => $signature]);
    config(['depot.pickup.service_codes' => ['RETRAIT']]);
    $role = Role::where('organization_id', $this->org->id)->where('code', RoleSeeder::DEPOT_AGENT_CODE)->sole();
    RolePermission::where('role_id', $role->id)->where('permission_id', Permission::where('code', 'depot_pickups.handover')->value('id'))->delete();
    $forbidden = ($this->handOver)(['signatureSha256' => $signature]);

    expect($longId['code'])->toBe('invalid')->and($absent['code'])->toBe('invalid')->and($notPickup['code'])->toBe('not_found')
        ->and($forbidden['code'])->toBe('forbidden')->and(DepotPickup::count())->toBe(0)->and(ProofOfDelivery::count())->toBe(0);
});
