<?php

use App\Modules\Agencies\Models\Depot;
use App\Modules\Stock\Models\StockLocation;
use App\Modules\Tours\Enums\TourStatus;
use Illuminate\Support\Carbon;
use Tests\Support\DriverLoading;
use Tests\Support\MobileUsers;

/**
 * Le stock du dépôt face au retour : un colis déchargé n'y est qu'une fois
 * confirmé ; un colis non retrouvé à la clôture n'y revient pas ; une tournée
 * terminée sans retour rend ses colis (le portail fournisseur en dépend). Les
 * changements disent chaque passage (tombstone à la sortie, colis au retour).
 */
beforeEach(function (): void {
    $this->seed();
    Carbon::setTestNow(now());
    $this->s = DriverLoading::scenario();
    $this->s->tour->update(['status' => TourStatus::IN_PROGRESS, 'actual_start_at' => now()]);
    $this->depot = Depot::findOrFail($this->s->tour->depot_id);
    $shelf = StockLocation::factory()->forDepot($this->depot)->create(['location_code' => 'A-01']);
    $this->b1 = ($this->s->line)('B-1')->package;
    $this->b1->update(['current_stock_location_id' => $shelf->id]);
    $this->headers = ['driver' => MobileUsers::headers($this, 'chauffeur@depot.test'), 'depot' => MobileUsers::headers($this, 'agent@depot.test')];
    $this->as = function (string $who, array $operations): array {
        app('auth')->forgetGuards();

        return $this->withHeaders($this->headers[$who])->postJson('/api/v1/mobile/sync/operations', ['protocol' => 1, 'operations' => $operations])->assertOk()->json('results');
    };
    $this->op = fn (string $type, array $payload = []): array => DriverLoading::operation($type, $this->s->tour, $payload);
    $this->depotGet = function (string $url): array {
        app('auth')->forgetGuards();

        return $this->withHeaders($this->headers['depot'])->getJson('/api/v1/mobile/sync/'.$url)->assertOk()->json();
    };
    // Tout le téléchargement initial : les codes-barres au stock, et le curseur de sa première page.
    $this->stock = function (): array {
        [$codes, $after, $cursor] = [[], null, null];
        do {
            $page = ($this->depotGet)("bootstrap?scope=depot:{$this->depot->id}".($after === null ? '' : '&after='.urlencode($after)));
            [$codes, $after, $cursor] = [[...$codes, ...collect($page['entities']['packages'] ?? [])->pluck('barcode')->all()], $page['next'], $cursor ?? $page['cursor']];
        } while (! $page['complete']);

        return [$codes, $cursor];
    };
    $this->changes = fn (string $cursor): array => ($this->depotGet)("changes?scope=depot:{$this->depot->id}&since=".urlencode($cursor));
    $this->tombstoned = fn (array $changes): bool => collect($changes['tombstones'])->pluck('id')->contains($this->b1->id);
    $this->upserted = fn (array $changes): bool => collect($changes['upserts']['packages'])->pluck('barcode')->contains('B-1');
    $this->later = fn () => Carbon::setTestNow(now()->addMinutes(5)); // au-delà du recouvrement du curseur (5 s)
    ($this->as)('driver', [($this->op)('tour.package.load', ['packageBarcode' => 'B-1'])]);
});

it('garde hors du stock un colis déchargé (tombstone), et l’y rend à la confirmation', function (): void {
    // Vu au stock : la tournée terminée sans retour l'y a rendu ; puis le chauffeur le décharge.
    $this->s->tour->update(['status' => TourStatus::COMPLETED]);
    ($this->later)();
    [$before, $cursor] = ($this->stock)();
    ($this->later)();
    ($this->as)('driver', [($this->op)('tour.package.unload', ['packageBarcode' => 'B-1', 'condition' => 'ok'])]);
    $unloaded = ($this->changes)($cursor);
    [$onDock, $cursor] = ($this->stock)();

    ($this->later)();
    ($this->as)('depot', [($this->op)('depot.return.confirm', ['packageBarcode' => 'B-1', 'condition' => 'ok'])]);
    $returned = ($this->changes)($cursor);
    [$after] = ($this->stock)();

    expect($before)->toContain('B-1')->and(($this->tombstoned)($unloaded))->toBeTrue()->and(($this->upserted)($unloaded))->toBeFalse()->and($onDock)->not->toContain('B-1')
        ->and(($this->upserted)($returned))->toBeTrue()->and(($this->tombstoned)($returned))->toBeFalse()->and($after)->toContain('B-1');
});

it('rend au stock les colis d’une tournée terminée sans retour (le portail fournisseur en dépend)', function (string $status): void {
    [$inTruck] = ($this->stock)();
    $this->s->tour->update(['status' => $status]);

    expect($inTruck)->not->toContain('B-1')->and(($this->stock)()[0])->toContain('B-1');
})->with(['completed', 'cancelled']);

it('ne rend pas au stock les colis qu’un retour ouvert attend encore', function (): void {
    $this->s->tour->update(['status' => TourStatus::COMPLETED]);
    ($this->later)();
    [$free, $cursor] = ($this->stock)();
    ($this->later)();
    ($this->as)('driver', [($this->op)('tour.return.submit', ['reason' => 'Parti sans décharger'])]);

    expect($free)->toContain('B-1')->and(($this->stock)()[0])->not->toContain('B-1')
        ->and(($this->tombstoned)(($this->changes)($cursor)))->toBeTrue();
});

it('garde hors du stock un colis non retrouvé à la clôture, jusqu’à ce qu’il soit retrouvé', function (): void {
    $this->s->tour->update(['status' => TourStatus::COMPLETED]);
    ($this->later)();
    [, $cursor] = ($this->stock)();
    ($this->later)();
    ($this->as)('depot', [($this->op)('depot.return.close', ['reason' => 'Introuvable'])]);
    $closed = ($this->changes)($cursor);
    [$missing, $cursor] = ($this->stock)();

    ($this->later)();
    ($this->as)('depot', [($this->op)('depot.return.confirm', ['packageBarcode' => 'B-1', 'condition' => 'ok'])]);
    $found = ($this->changes)($cursor);

    expect(($this->tombstoned)($closed))->toBeTrue()->and($missing)->not->toContain('B-1')
        ->and(($this->upserted)($found))->toBeTrue()->and(($this->stock)()[0])->toContain('B-1');
});
