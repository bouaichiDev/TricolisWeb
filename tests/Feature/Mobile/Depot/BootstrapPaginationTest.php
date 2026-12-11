<?php

use App\Modules\Customers\Models\Customer;
use App\Modules\Packages\Models\Package;
use App\Modules\Receptions\Models\Reception;
use App\Modules\Stock\Models\StockLocation;
use Illuminate\Support\Str;
use Tests\Support\DriverLoading;
use Tests\Support\MobileUsers;
use Tests\Support\Receptions;

/**
 * Le téléchargement initial se reprend : pagination par clé, jeton sans état serveur (`after`). Une ligne insérée ou
 * supprimée entre deux pages ne fait ni sauter ni répéter une autre ligne ; un jeton illisible est un 422 ; seul le
 * curseur de la première page sert ensuite, et il rattrape ce qui a changé pendant le téléchargement.
 */
beforeEach(function (): void {
    $this->seed();
    $this->s = DriverLoading::scenario();
    $this->depot = $this->s->tour->depot;
    $this->customer = Customer::where('organization_id', $this->s->org->id)->where('code', 'ikea')->sole();
    $this->scope = "depot:{$this->depot->id}";
    $this->headers = MobileUsers::headers($this, 'agent@depot.test');
    $this->bootstrap = fn (?string $after = null) => $this->withHeaders($this->headers)->getJson('/api/v1/mobile/sync/bootstrap?'.http_build_query(['scope' => $this->scope, ...($after === null ? [] : ['after' => $after])]));
    $order = Package::where('barcode', 'B-1')->sole()->order;
    $shelf = StockLocation::factory()->forDepot($this->depot)->create(['location_code' => 'A-01']);
    $this->stored = fn (string $barcode, ?string $id = null) => Package::factory()->create(['order_id' => $order->id, 'barcode' => $barcode, 'current_stock_location_id' => $shelf->id, ...($id === null ? [] : ['id' => $id])]);
    foreach (range(1, 7) as $i) {
        ($this->stored)("S-{$i}");
    }
    config(['mobile.sync.page_size' => 2]);
    // Enchaîne les pages à partir d'un jeton ; `between` agit entre deux pages (numéro, identifiants déjà reçus).
    $this->walk = function (?string $after = null, ?callable $between = null): array {
        $seen = ['packages' => [], 'receptions' => [], 'pages' => 0, 'cursors' => []];
        do {
            $page = ($this->bootstrap)($after)->assertOk()->json();
            $seen['pages']++;
            $seen['cursors'][] = $page['cursor'];
            $seen['packages'] = [...$seen['packages'], ...array_column($page['entities']['packages'] ?? [], 'barcode')];
            $seen['receptions'] = [...$seen['receptions'], ...array_column($page['entities']['receptions'] ?? [], 'id')];
            $seen['snapshots'][] = isset($page['entities']['tours']);
            $seen['referentials'][] = $page['referentials'] !== null;
            $after = $page['complete'] ? null : $page['next'];
            if ($between !== null && $after !== null) {
                $between($seen['pages'], $seen, $after);
            }
        } while ($after !== null);

        return $seen;
    };
});

it('refuse un jeton illisible : 422 avec ses erreurs de validation', function (string $after): void {
    ($this->bootstrap)($after)->assertUnprocessable()->assertJsonValidationErrors(['after']);
})->with(['n-importe-quoi', 'packages:n-importe-quoi', 'packages:01JZZZ', "01JZZZZZZZZZZZZZZZZZZZZZZZ' OR 1=1", 'autre:01JZZZZZZZZZZZZZZZZZZZZZZZ']);

it('refuse un jeton qui n’est pas une chaîne, et tout jeton sur le périmètre chauffeur, en une seule page', function (): void {
    $this->withHeaders($this->headers)->getJson('/api/v1/mobile/sync/bootstrap?'.http_build_query(['scope' => $this->scope, 'after' => ['x']]))
        ->assertUnprocessable()->assertJsonValidationErrors(['after']);
    app('auth')->forgetGuards();
    $this->withHeaders(MobileUsers::headers($this, 'chauffeur@depot.test'))->getJson('/api/v1/mobile/sync/bootstrap?scope=driver&after=packages:')
        ->assertUnprocessable()->assertJsonValidationErrors(['after']);
});

it('sert chaque colis une fois, instantanés et référentiels sur la première page seulement', function (): void {
    $seen = ($this->walk)();

    expect($seen['packages'])->toHaveCount(count(array_unique($seen['packages'])))
        ->and($seen['packages'])->toContain('S-1', 'S-7')
        ->and($seen['snapshots'][0])->toBeTrue()->and(array_filter(array_slice($seen['snapshots'], 1)))->toBe([])
        ->and($seen['referentials'][0])->toBeTrue()->and(array_filter(array_slice($seen['referentials'], 1)))->toBe([]);
});

it('rend la même page pour le même jeton, sans aucun état serveur', function (): void {
    $next = ($this->bootstrap)()->assertOk()->json('next');
    $page = ($this->bootstrap)($next)->assertOk()->json();
    $stock = ($this->bootstrap)($page['next'])->assertOk()->json();

    app('auth')->forgetGuards();
    $this->headers = MobileUsers::headers($this, 'agent@depot.test');

    expect(($this->bootstrap)($page['next'])->assertOk()->json('entities'))->toEqual($stock['entities']);
});

it('ne saute ni ne répète rien quand une ligne est insérée ou supprimée entre deux pages', function (): void {
    $baseline = ($this->walk)()['packages'];
    $removed = null;

    $seen = ($this->walk)(null, function (int $page, array $already, string $next) use (&$removed): void {
        if (! str_starts_with($next, 'packages:') || $already['packages'] === []) {
            return;
        }
        if ($removed === null) {
            // Une ligne déjà servie disparaît, une autre arrive derrière le jeton (identifiant plus petit), une autre devant.
            $removed = $already['packages'][0];
            Package::where('barcode', $removed)->delete();
            ($this->stored)('DERRIERE', '00000000000000000000000000');
            ($this->stored)('DEVANT', (string) Str::ulid(now()->addYear()));
        }
    });

    // Le jeton de l'instant de la suppression est resté valide : tout ce qui suivait arrive une fois, ni plus ni moins.
    expect($seen['packages'])->toHaveCount(count(array_unique($seen['packages'])))
        ->and($seen['packages'])->toContain('DEVANT')->not->toContain('DERRIERE')
        ->and(array_values(array_diff($baseline, $seen['packages'])))->toBe([]);
});

it('supprime la ligne même du jeton : la suite reste juste, sans saut', function (): void {
    $first = ($this->bootstrap)()->assertOk()->json();
    $reception = ($this->bootstrap)($first['next'])->assertOk()->json();
    $stock = ($this->bootstrap)($reception['next'])->assertOk()->json();
    $lastServed = end($stock['entities']['packages']);
    $rest = ($this->walk)($stock['next'])['packages'];

    Package::whereKey($lastServed['id'])->delete();

    expect(($this->walk)($stock['next'])['packages'])->toEqual($rest);
});

it('pagine aussi les réceptions par clé : une réception insérée derrière le jeton ne décale rien', function (): void {
    foreach (range(1, 4) as $i) {
        Receptions::reception($this->customer, $this->depot, "R-{$i}", ["R-{$i}"]);
    }
    $all = ($this->walk)()['receptions'];
    $added = false;

    $seen = ($this->walk)(null, function () use (&$added): void {
        if (! $added) {
            $added = true;
            Reception::forceCreate(['id' => '00000000000000000000000000', 'organization_id' => $this->s->org->id, 'customer_id' => $this->customer->id, 'depot_id' => $this->depot->id, 'external_number' => 'DERRIERE', 'status' => 'expected']);
        }
    });

    expect($seen['receptions'])->toEqual($all)->and(count($all))->toBeGreaterThan(2);
});

it('borne une page de réceptions par ses colis, sans jamais couper une réception', function (): void {
    $sizes = ['R-A' => 6, 'R-B' => 5, 'R-C' => 10, 'R-D' => 1];
    foreach ($sizes as $number => $size) {
        Receptions::reception($this->customer, $this->depot, $number, array_map(static fn (int $i): string => "{$number}-{$i}", range(1, $size)));
    }
    $pages = [];
    $after = null;
    do {
        $page = ($this->bootstrap)($after)->assertOk()->json();
        if (isset($page['entities']['receptions'])) {
            $pages[] = $page['entities'];
        }
        $after = $page['next'];
    } while (! str_starts_with((string) $after, 'packages:'));

    $received = collect($pages)->flatMap(static fn (array $entities): array => $entities['receptionPackages']);
    // Au plus quatre fois `page_size` (2), sauf une réception seule plus grosse ; chacune avec tous ses colis, sur une seule page.
    foreach ($pages as $entities) {
        expect(count($entities['receptions']) === 1 || count($entities['receptionPackages']) <= 8)->toBeTrue();
        foreach ($entities['receptions'] as $reception) {
            expect(collect($entities['receptionPackages'])->where('receptionId', $reception['id'])->count())->toBe($received->where('receptionId', $reception['id'])->count());
        }
    }
    expect(count($pages))->toBeGreaterThan(2)->and($received->pluck('barcode')->all())->toHaveCount(array_sum($sizes) + 3)
        ->and(collect($pages)->flatMap(static fn (array $entities): array => array_column($entities['receptions'], 'id'))->duplicates()->all())->toBe([]);
});

it('garde au delta ce qui change pendant le téléchargement : le curseur de la première page le rattrape', function (): void {
    $added = null;
    $seen = ($this->walk)(null, function (int $page, array $already) use (&$added): void {
        if ($added === null && $already['packages'] !== []) {
            $added = ($this->stored)('DERRIERE', '00000000000000000000000000');
        }
    });

    $changes = $this->withHeaders($this->headers)->getJson('/api/v1/mobile/sync/changes?'.http_build_query(['scope' => $this->scope, 'since' => $seen['cursors'][0]]))->assertOk()->json();

    expect($seen['packages'])->not->toContain('DERRIERE')
        ->and(array_column($changes['upserts']['packages'], 'barcode'))->toContain('DERRIERE');
});
