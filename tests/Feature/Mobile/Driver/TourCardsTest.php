<?php

use App\Http\Resources\Api\V1\Tours\TourDetailResource;
use App\Modules\Addresses\Models\Address;
use App\Modules\Addresses\Models\EntityAddress;
use App\Modules\Orders\Models\OrderLine;
use App\Modules\Orders\Models\OrderService;
use App\Modules\Orders\Models\OrderServicePackage;
use App\Modules\Organizations\Models\Organization;
use App\Modules\Packages\Models\Package;
use App\Modules\Packages\Models\PackageOrderLine;
use App\Modules\Tours\Actions\RecalculateTourTotals;
use App\Shared\Database\MorphMap;
use Illuminate\Support\Arr;
use Tests\Support\Mobile\SyncChain;
use Tests\Support\MobileTours;

/**
 * La carte d'une tournée chez le chauffeur : distance, durées, poids, volume, départ. Une valeur inconnue reste inconnue,
 * un colis ne compte qu'une fois, et le départ est celui de la tournée.
 */
beforeEach(function (): void {
    $this->seed();
    $this->c = SyncChain::start($this);
    $this->card = fn (): array => collect($this->c->pull('driver', 'bootstrap', ['scope' => 'driver'])->assertOk()->json('entities.tours'))->firstWhere('id', $this->c->tour->id)['card'];
    $this->measure = fn (string $barcode, ?float $weight, ?float $volume) => Package::where('barcode', $barcode)->update(['weight' => $weight ?? 0, 'volume' => $volume ?? 0]);
});

it('ne dit rien de ce qu’il ne sait pas : aucun zéro, aucune estimation', function (): void {
    ($this->measure)('C-1', null, null);
    ($this->measure)('C-2', null, null);
    $this->c->tour->update(['distance_meters' => 0, 'total_weight' => 0, 'total_volume' => 0, 'working_time_minutes' => 0, 'driving_time_minutes' => 0, 'planned_start_at' => null, 'planned_end_at' => null]);

    expect(($this->card)())->toMatchArray(['distanceMeters' => null, 'plannedMinutes' => null, 'estimatedMinutes' => null, 'weightKg' => null, 'volumeM3' => null]);
});

it('additionne les colis distincts de la tournée', function (): void {
    ($this->measure)('C-1', 12.5, 0.25);
    ($this->measure)('C-2', 7.5, 0.5);

    expect(($this->card)())->toMatchArray(['weightKg' => 20.0, 'weightComplete' => true, 'volumeM3' => 0.75, 'volumeComplete' => true]);
});

it('ne reprend plus `tours.total_*` : sans aucun colis mesuré, le poids est inconnu', function (): void {
    // Avant : repli sur `tours.total_*`, qui pouvait compter deux fois. Les colonnes viennent désormais du même calcul.
    $this->c->tour->update(['total_weight' => 999, 'total_volume' => 99]);
    ($this->measure)('C-1', 5, 1);
    ($this->measure)('C-2', 5, 1);
    expect(($this->card)())->toMatchArray(['weightKg' => 10.0, 'volumeM3' => 2.0, 'packageCount' => 2]);

    ($this->measure)('C-1', null, null);
    ($this->measure)('C-2', null, null);
    expect(($this->card)())->toMatchArray(['weightKg' => null, 'volumeM3' => null, 'weightComplete' => false, 'packageCount' => 2]);
});

it('sert la même charge que les ressources et les colonnes, avec la charge restante', function (): void {
    ($this->measure)('C-1', 12.5, 0.25);
    ($this->measure)('C-2', 7.5, 0.5);
    app(RecalculateTourTotals::class)->execute($this->c->tour->fresh());
    $tour = $this->c->tour->fresh();
    $load = (new TourDetailResource($tour))->resolve()['load'];
    OrderServicePackage::whereHas('package', fn ($package) => $package->where('barcode', 'C-1'))->update(['status' => 'delivered']);

    expect(Arr::except(($this->card)(), ['remaining']))->toMatchArray(Arr::only($load, ['weightKg', 'weightComplete', 'volumeM3', 'volumeComplete', 'packageCount']))
        ->and((float) $tour->total_weight)->toBe($load['weightKg'])->and($tour->total_packages)->toBe($load['packageCount'])
        ->and(($this->card)()['remaining'])->toBe(['weightKg' => 7.5, 'volumeM3' => 0.5, 'packages' => 1]);
});

it('signale un total incomplet quand un colis n’est pas mesuré', function (): void {
    ($this->measure)('C-1', 12, 1);
    ($this->measure)('C-2', null, 1);

    expect(($this->card)())->toMatchArray(['weightKg' => 12.0, 'weightComplete' => false, 'volumeM3' => 2.0, 'volumeComplete' => true]);
});

it('ne compte pas deux fois un colis servi par deux services de la tournée', function (): void {
    ($this->measure)('C-1', 10, 1);
    ($this->measure)('C-2', 20, 2);
    $packages = Package::whereIn('barcode', ['C-1', 'C-2'])->orderBy('barcode')->get();
    MobileTours::plan($this->c->tour, $packages[0]->order, $packages->all(), 2);

    expect(OrderService::whereHas('tourStopServices.tourStop', fn ($stop) => $stop->where('tour_id', $this->c->tour->id))->count())->toBeGreaterThan(1)
        ->and(($this->card)())->toMatchArray(['weightKg' => 30.0, 'volumeM3' => 3.0]);
});

it('ne compte pas un carton dans sa palette quand les deux sont sur la tournée', function (): void {
    ($this->measure)('C-1', 40, 2);
    ($this->measure)('C-2', 15, 0.5);
    Package::where('barcode', 'C-2')->update(['parent_package_id' => Package::where('barcode', 'C-1')->value('id')]);

    expect(($this->card)())->toMatchArray(['weightKg' => 40.0, 'volumeM3' => 2.0]);
});

it('compte un carton seul si sa palette n’est pas sur la tournée', function (): void {
    ($this->measure)('C-1', 3, 0.5);
    ($this->measure)('C-2', 4, 0.5);
    $palette = Package::where('barcode', 'C-1')->first()->replicate(['barcode']);
    $palette->fill(['barcode' => 'PAL-1', 'weight' => 500, 'volume' => 9])->save();
    Package::where('barcode', 'C-2')->update(['parent_package_id' => $palette->id]);

    expect(($this->card)())->toMatchArray(['weightKg' => 7.0, 'volumeM3' => 1.0]);
});

it('ne dépend pas des articles : répartis entre colis ou groupés dans un seul, ils ne comptent pas en plus', function (): void {
    ($this->measure)('C-1', 10, 1);
    ($this->measure)('C-2', 10, 1);
    [$first, $second] = Package::whereIn('barcode', ['C-1', 'C-2'])->orderBy('barcode')->get()->all();
    $split = OrderLine::factory()->create(['order_id' => $first->order_id, 'weight' => 100, 'volume' => 50, 'quantity' => 2]);
    $grouped = OrderLine::factory()->create(['order_id' => $first->order_id, 'weight' => 100, 'volume' => 50, 'quantity' => 1]);
    foreach ([[$first, $split], [$second, $split], [$first, $grouped]] as [$package, $line]) {
        PackageOrderLine::create(['package_id' => $package->id, 'order_line_id' => $line->id, 'quantity' => 1]);
    }

    expect(($this->card)())->toMatchArray(['weightKg' => 20.0, 'volumeM3' => 2.0]);
});

it('la distance vient de la tournée, nulle si l’itinéraire n’est pas calculé', function (): void {
    $this->c->tour->update(['distance_meters' => 42_500]);
    expect(($this->card)()['distanceMeters'])->toBe(42_500);
});

it('distingue la durée planifiée de l’estimation', function (): void {
    $this->c->tour->update(['planned_start_at' => '2026-11-04 08:00:00', 'planned_end_at' => '2026-11-04 17:30:00', 'working_time_minutes' => 300, 'driving_time_minutes' => 120]);
    expect(($this->card)())->toMatchArray(['plannedMinutes' => 570, 'estimatedMinutes' => 300]);

    $this->c->tour->update(['planned_end_at' => null, 'working_time_minutes' => 0]);
    expect(($this->card)())->toMatchArray(['plannedMinutes' => null, 'estimatedMinutes' => 120]);
});

it('compte la nuit d’un changement d’heure dans le fuseau de l’organisation', function (string $start, string $end, int $minutes): void {
    Organization::whereKey($this->c->org->id)->update(['timezone' => 'Europe/Paris']);
    $this->c->tour->update(['planned_start_at' => $start, 'planned_end_at' => $end]);

    expect(($this->card)()['plannedMinutes'])->toBe($minutes);
})->with([
    'heure d’été : une heure de moins' => ['2026-03-29 01:00:00', '2026-03-29 05:00:00', 180],
    'heure d’hiver : une heure de plus' => ['2026-10-25 01:00:00', '2026-10-25 05:00:00', 300],
    'nuit ordinaire sur deux jours' => ['2026-11-04 22:00:00', '2026-11-05 06:00:00', 480],
]);

it('une fin avant le début ne donne pas de durée négative', function (): void {
    $this->c->tour->update(['planned_start_at' => '2026-11-04 17:00:00', 'planned_end_at' => '2026-11-04 08:00:00']);

    expect(($this->card)()['plannedMinutes'])->toBeNull();
});

it('le départ est le dépôt de la tournée, avec son adresse principale et ses coordonnées', function (): void {
    $other = Address::factory()->create(['address_line_1' => 'Bureau', 'city' => 'Ailleurs', 'latitude' => null, 'longitude' => null]);
    $main = Address::factory()->create(['address_line_1' => '12 rue du Port', 'postal_code' => '1003', 'city' => 'Lausanne', 'latitude' => 46.5, 'longitude' => 6.6]);
    EntityAddress::create(['entity_type' => MorphMap::DEPOT, 'entity_id' => $this->c->depot->id, 'organization_id' => $this->c->org->id, 'address_id' => $other->id, 'is_default' => false]);
    EntityAddress::create(['entity_type' => MorphMap::DEPOT, 'entity_id' => $this->c->depot->id, 'organization_id' => $this->c->org->id, 'address_id' => $main->id, 'is_default' => true]);

    expect(($this->card)()['departure'])->toBe(['name' => $this->c->depot->name, 'line1' => '12 rue du Port', 'postalCode' => '1003', 'city' => 'Lausanne', 'latitude' => 46.5, 'longitude' => 6.6]);
});

it('un dépôt sans adresse garde son nom, sans coordonnées inventées', function (): void {
    expect(($this->card)()['departure'])->toBe(['name' => $this->c->depot->name, 'line1' => null, 'postalCode' => null, 'city' => null, 'latitude' => null, 'longitude' => null]);
});

it('sans dépôt, pas de départ : ni l’agence, ni le dépôt du chauffeur', function (): void {
    $this->c->tour->update(['depot_id' => null]);

    expect(($this->card)()['departure'])->toBeNull();
});

it('n’élargit pas le flux du dépôt', function (): void {
    $tours = $this->c->pull('depot', 'bootstrap', ['scope' => "depot:{$this->c->depot->id}"])->assertOk()->json('entities.tours');

    expect(collect($tours)->firstWhere('id', $this->c->tour->id))->not->toHaveKey('card');
});
