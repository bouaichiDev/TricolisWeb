<?php

use App\Modules\Agencies\Models\Depot;
use App\Modules\Orders\Models\OrderServicePackage;
use App\Modules\Stock\Models\StockLocation;
use App\Modules\Tours\Models\Tour;
use Database\Seeders\DemoMobileSeeder;
use Illuminate\Support\Facades\DB;

/**
 * Le semis de démonstration mobile : les comptes des parcours Maestro, et ce que la synchronisation de chacun sert
 * réellement. On lit l'API comme l'application, jamais la base. Le déroulé des gestes est dans `DemoMobileFlowsTest`.
 */
beforeEach(function (): void {
    $this->seed();
    $this->seed(DemoMobileSeeder::class);
    $this->login = function (string $email): array {
        app('auth')->forgetGuards();

        return $this->postJson('/api/v1/mobile/auth/login', [
            'email' => $email, 'password' => 'password', 'deviceUid' => 'demo-'.md5($email), 'deviceName' => 'Pixel test', 'platform' => 'android', 'appVersion' => '1.0.0',
        ])->assertOk()->json('data');
    };
    $this->pull = function (string $token, string $scope): array {
        app('auth')->forgetGuards();
        $entities = [];
        $next = null;
        $referentials = null;
        do {
            $page = $this->withHeaders(['Authorization' => 'Bearer '.$token])
                ->getJson('/api/v1/mobile/sync/bootstrap?'.http_build_query(['scope' => $scope, 'after' => $next]))->assertOk()->json();
            $entities = array_merge_recursive($entities, $page['entities']);
            $referentials ??= $page['referentials'];
            $next = $page['next'] ?? null;
        } while (($page['complete'] ?? true) === false && $next !== null);

        return [$entities, $referentials];
    };
});

it('ouvre l’espace dépôt à l’agent, et lui sert réception, emplacement et tournées', function (): void {
    $profile = ($this->login)(DemoMobileSeeder::AGENT_EMAIL);
    expect($profile['spaces'])->toBe(['depot'])->and($profile['depots'])->toHaveCount(1)
        ->and($profile['permissions'])->toContain('receptions.check', 'packages.store', 'tours.prepare', 'tours.receive_returns');

    [$entities, $referentials] = ($this->pull)($profile['token'], 'depot:'.$profile['depots'][0]['id']);

    expect(collect($entities['receptions'])->pluck('displayNumber')->sort()->values()->all())->toBe(['IKEA-45879', 'IKEA-45880'])
        ->and(collect($entities['receptionPackages'])->pluck('barcode')->sort()->values()->all())->toBe(['B-1', 'B-2', 'O-1'])
        ->and(collect($entities['stockLocations'])->firstWhere('code', 'A-01')['barcode'])->toBe('LOC-A01')
        ->and(collect($entities['tours'])->pluck('number')->all())->toContain('T-JOUR')
        ->and(collect($entities['tourPackages'])->where('tourId', collect($entities['tours'])->firstWhere('number', 'T-JOUR')['id'])->pluck('package.barcode')->sort()->values()->all())->toBe(['B-1', 'B-2'])
        ->and(collect($referentials['statuses'])->where('source', 'order_service_package')->pluck('code')->all())->toContain('prepared', 'damaged');
});

it('ouvre l’espace chauffeur, et lui sert sa tournée, ses arrêts et le colis à restituer', function (): void {
    $profile = ($this->login)(DemoMobileSeeder::DRIVER_EMAIL);
    expect($profile['spaces'])->toBe(['driver']);

    [$entities] = ($this->pull)($profile['token'], 'driver');
    $tour = collect($entities['tours'])->sole();
    $lines = collect($entities['tourPackages'])->pluck('preparation', 'package.barcode');
    $stops = collect($entities['tourStops'])->sortBy('sequence')->values();

    expect($tour['number'])->toBe('T-MOI')
        ->and($lines->sortKeys()->all())->toBe(['M-1' => 'prepared', 'M-2' => 'pending', 'M-3' => 'prepared', 'M-4' => 'prepared', 'R-2' => 'prepared'])
        ->and($stops->pluck('sequence')->all())->toBe([1, 2])
        ->and($stops[0]['services'][0]['timed'])->toBeTrue()
        ->and($stops[1]['services'][0]['timed'])->toBeTrue()
        ->and(collect($stops[1]['services'][0]['articles'])->sole()['quantity'])->toBe(2)
        ->and($entities['driverActivities'])->toBe([])
        ->and(collect($entities['truckRestitutions'])->sole())->toMatchArray(['barcode' => 'X-1', 'tourNumber' => 'T-REPRISE', 'status' => 'loaded'])
        // L'ancienne tournée reste fermée : seule sa restitution est servie.
        ->and(json_encode($entities['tourStops']))->not->toContain('T-REPRISE');
});

it('ne laisse à chacun que son périmètre', function (): void {
    $agent = ($this->login)(DemoMobileSeeder::AGENT_EMAIL);
    $driver = ($this->login)(DemoMobileSeeder::DRIVER_EMAIL);
    app('auth')->forgetGuards();

    $this->withHeaders(['Authorization' => 'Bearer '.$agent['token']])->getJson('/api/v1/mobile/sync/bootstrap?scope=driver')->assertForbidden();
    app('auth')->forgetGuards();
    $this->withHeaders(['Authorization' => 'Bearer '.$driver['token']])->getJson('/api/v1/mobile/sync/bootstrap?scope=depot:'.$agent['depots'][0]['id'])->assertForbidden();
});

it('rejoué, ne crée aucun doublon et ne recharge pas le colis à restituer', function (): void {
    $tables = ['users', 'organization_users', 'user_roles', 'drivers', 'customers', 'orders', 'packages', 'receptions', 'reception_packages', 'tours', 'tour_stops', 'tour_stop_services', 'order_services', 'order_service_packages', 'stock_locations', 'audit_logs'];
    $counts = static fn (): array => array_map(static fn (string $table): int => DB::table($table)->count(), array_combine($tables, $tables));
    $before = $counts();
    $reprise = Tour::where('tour_number', 'T-REPRISE')->sole();

    $this->seed(DemoMobileSeeder::class);

    expect($counts())->toBe($before)
        ->and(Tour::where('tour_number', 'T-REPRISE')->sole()->driver_id)->toBe($reprise->driver_id);
});

it('garde la progression d’un parcours déjà joué', function (): void {
    $line = OrderServicePackage::whereHas('package', static fn ($package) => $package->where('barcode', 'M-1'))->sole();
    $line->forceFill(['status' => 'loaded'])->save();

    $this->seed(DemoMobileSeeder::class);

    expect($line->fresh()->status)->toBe('loaded');
});

it('range l’emplacement A-01 dans le seul dépôt de l’agent', function (): void {
    $location = StockLocation::where('location_code', 'A-01')->where('barcode', 'LOC-A01')->sole();

    expect(Depot::whereKey($location->depot_id)->sole()->code)->toBe(DemoMobileSeeder::DEPOT_CODE)->and($location->status)->toBe('active');
});

it('refuse la production, sans rien écrire', function (): void {
    StockLocation::where('location_code', 'A-01')->delete();
    // La garde lit la configuration, que `--env` ne change pas : c'est elle que ce test fait passer en production.
    config(['app.env' => 'production']);

    expect(fn () => (new DemoMobileSeeder)->run())->toThrow(RuntimeException::class, 'production')
        ->and(StockLocation::where('location_code', 'A-01')->exists())->toBeFalse();
});
