<?php

declare(strict_types=1);

namespace Tests\Support\Mobile;

use App\Modules\Agencies\Models\Depot;
use App\Modules\Customers\Models\Customer;
use App\Modules\Drivers\Models\Driver;
use App\Modules\Orders\Enums\OrderServiceStatus;
use App\Modules\Orders\Models\OrderService;
use App\Modules\Orders\Models\OrderServicePackage;
use App\Modules\Organizations\Models\Organization;
use App\Modules\Packages\Models\Package;
use App\Modules\Receptions\Models\Reception;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Models\TourStop;
use Illuminate\Support\Str;
use Tests\Support\MobileTours;
use Tests\Support\MobileUsers;
use Tests\Support\Receptions;

/**
 * La chaîne réception → préparation → chargement → livraison → retour, avec un appareil de dépôt et un appareil de
 * chauffeur, par les vraies routes : une réception C-1 / C-2, un service qui porte les deux colis sur une tournée
 * planifiée, et chaque geste tel que l'application l'envoie. Une opération reste un tableau : on peut la rejouer.
 */
final class SyncChain
{
    /** @param  array<string, array<string, string>>  $headers */
    private function __construct(
        private readonly mixed $test,
        public readonly Organization $org,
        public readonly Depot $depot,
        public readonly Driver $driver,
        public readonly Reception $reception,
        public readonly Tour $tour,
        public readonly OrderService $service,
        public readonly TourStop $stop,
        public readonly array $headers,
    ) {}

    public static function start(mixed $test): self
    {
        $org = authOrganization();
        [, $depot] = MobileUsers::depotAgent($org);
        [, $driver] = MobileUsers::driver($org);
        $reception = Receptions::reception(Customer::factory()->create(['organization_id' => $org->id, 'code' => 'ikea']), $depot, '45879', ['C-1', 'C-2']);
        $packages = Package::whereIn('barcode', ['C-1', 'C-2'])->orderBy('barcode')->get();
        $tour = MobileTours::tour($depot, 'T-CHAINE', ['driver_id' => $driver->id]);
        $service = MobileTours::plan($tour, $packages[0]->order, $packages->all());
        $service->forceFill(['status' => OrderServiceStatus::PLANNED])->save();
        $headers = ['depot' => MobileUsers::headers($test, 'agent@depot.test'), 'driver' => MobileUsers::headers($test, 'chauffeur@depot.test')];

        return new self($test, $org, $depot, $driver, $reception, $tour, $service, TourStop::where('tour_id', $tour->id)->sole(), $headers);
    }

    /**
     * @param  list<array<string, mixed>>  $operations
     * @return list<array<string, mixed>>
     */
    public function push(string $who, array $operations): array
    {
        app('auth')->forgetGuards();

        return $this->test->withHeaders($this->headers[$who])->postJson('/api/v1/mobile/sync/operations', ['protocol' => 1, 'operations' => $operations])->assertOk()->json('results');
    }

    /** @param  array<string, mixed>  $query */
    public function pull(string $who, string $route, array $query): mixed
    {
        app('auth')->forgetGuards();

        return $this->test->withHeaders($this->headers[$who])->getJson("/api/v1/mobile/sync/{$route}?".http_build_query($query));
    }

    public function line(string $barcode): OrderServicePackage
    {
        return OrderServicePackage::whereHas('package', static fn ($package) => $package->where('barcode', $barcode))->sole();
    }

    /** @param  array<string, mixed>  $payload */
    public function operation(string $type, array $payload): array
    {
        return [
            'operationId' => (string) Str::uuid(), 'type' => $type, 'dependsOn' => [], 'entityVersion' => null,
            'target' => ['type' => 'tour', 'id' => $this->tour->id], 'occurredAtDevice' => now()->toIso8601String(), 'payload' => ['tourId' => $this->tour->id, ...$payload],
        ];
    }

    public function check(string $barcode, string $presence = 'received', ?int $version = null): array
    {
        return [...$this->operation('reception.package.check', [
            'receptionId' => $this->reception->id, 'packageBarcode' => $barcode, 'presence' => $presence, 'condition' => $presence === 'received' ? 'intact' : 'unknown',
        ]), 'entityVersion' => $version];
    }

    public function prepare(string $barcode, string $status = 'prepared', string $expected = 'pending'): array
    {
        return $this->operation('tour.package.prepare', ['packageBarcode' => $barcode, 'status' => $status, 'expectedStatus' => $expected]);
    }

    public function load(string $barcode): array
    {
        return $this->operation('tour.package.load', ['packageBarcode' => $barcode]);
    }

    public function depart(bool $partial = false, ?string $reason = null): array
    {
        return $this->operation('tour.depart', ['partial' => $partial, 'reason' => $reason]);
    }

    public function arrive(): array
    {
        return $this->operation('tour.stop.arrive', ['stopId' => $this->stop->id]);
    }

    public function deliver(string $barcode, string $status = 'delivered', ?string $reason = null): array
    {
        return $this->operation('tour.package.deliver', ['packageBarcode' => $barcode, 'status' => $status, 'reason' => $reason]);
    }

    public function proof(string $recipient = 'Anne Dupont'): array
    {
        return $this->operation('tour.stop.proof', [
            'orderServiceId' => $this->service->id, 'recipientName' => $recipient, 'noSignatureReason' => 'Client pressé', 'signerInformed' => false,
        ]);
    }

    public function closeService(string $status = 'completed'): array
    {
        return $this->operation('tour.service.close', ['orderServiceId' => $this->service->id, 'status' => $status]);
    }

    public function completeStop(): array
    {
        return $this->operation('tour.stop.complete', ['stopId' => $this->stop->id]);
    }

    public function unload(string $barcode): array
    {
        return $this->operation('tour.package.unload', ['packageBarcode' => $barcode, 'condition' => 'ok']);
    }

    public function submitReturn(): array
    {
        return $this->operation('tour.return.submit', []);
    }

    public function confirm(string $barcode): array
    {
        return $this->operation('depot.return.confirm', ['packageBarcode' => $barcode, 'condition' => 'ok']);
    }

    public function closeReturn(): array
    {
        return $this->operation('depot.return.close', []);
    }
}
