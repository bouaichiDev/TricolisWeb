<?php

use App\Modules\Customers\Models\Customer;
use App\Modules\Mobile\Sync\SyncCursor;
use App\Modules\Packages\Models\Package;
use App\Modules\Statuses\Models\Status;
use App\Modules\Stock\Models\StockLocation;
use App\Modules\Tours\Enums\TourStopStatus;
use App\Modules\Tours\Models\TourStop;
use Carbon\CarbonImmutable;
use Illuminate\Support\Carbon;
use Tests\Support\DriverActivities;
use Tests\Support\DriverLoading;
use Tests\Support\MobileUsers;
use Tests\Support\Receptions;

/**
 * Empreinte d'instantané : les tournées et leurs lignes, arrêts, retours, activités, emplacements et référentiels sont
 * servis entiers à chaque passage. Inchangés, ils ne repartent pas (`snapshotsUnchanged`) ; les deltas (réceptions,
 * colis, tombstones) et le curseur, si. Un ancien client qui n'envoie pas d'empreinte reçoit tout.
 */
beforeEach(function (): void {
    $this->seed();
    $this->s = DriverLoading::scenario();
    $this->depot = $this->s->tour->depot;
    $this->depotScope = "depot:{$this->depot->id}";
    $this->since = fn (): string => SyncCursor::encode(CarbonImmutable::now()->subMinute());
    $this->pull = function (string $who, string $scope, ?string $etag = null) {
        app('auth')->forgetGuards();
        $query = ['scope' => $scope, 'since' => ($this->since)(), ...($etag === null ? [] : ['etag' => $etag])];

        return $this->withHeaders(MobileUsers::headers($this, $who))->getJson('/api/v1/mobile/sync/changes?'.http_build_query($query))->assertOk();
    };
});

it('sert une réponse complète et une empreinte à un client qui n’en envoie pas', function (): void {
    $full = ($this->pull)('agent@depot.test', $this->depotScope)->json();

    expect($full['etag'])->toBeString()->not->toBe('')
        ->and($full)->not->toHaveKey('snapshotsUnchanged')
        ->and($full['upserts'])->toHaveKeys(['tours', 'tourPackages', 'tourReturns', 'stockLocations', 'receptions', 'packages'])
        ->and($full)->toHaveKey('referentials');
});

it('omet les instantanés du dépôt inchangés, garde deltas et curseur', function (): void {
    $etag = ($this->pull)('agent@depot.test', $this->depotScope)->json('etag');
    Carbon::setTestNow(now()->addMinutes(10));
    Package::where('barcode', 'B-2')->sole()->touch();
    Receptions::reception(Customer::factory()->create(['organization_id' => $this->s->org->id]), $this->depot, '777', ['N-1']);

    $next = ($this->pull)('agent@depot.test', $this->depotScope, $etag)->json();

    expect($next['snapshotsUnchanged'])->toBeTrue()->and($next['etag'])->toBe($etag)->and($next['cursor'])->toBeString()
        ->and($next)->not->toHaveKey('referentials')
        ->and($next['upserts'])->not->toHaveKeys(['tours', 'tourPackages', 'tourReturns', 'stockLocations'])
        ->and(collect($next['upserts']['receptions'])->pluck('externalNumber')->all())->toContain('777')
        ->and(collect($next['upserts']['receptionPackages'])->pluck('barcode')->all())->toContain('N-1')
        ->and($next)->toHaveKey('tombstones');
});

it('omet les instantanés du chauffeur inchangés : il ne reste que le curseur', function (): void {
    $etag = ($this->pull)('chauffeur@depot.test', 'driver')->json('etag');

    $response = ($this->pull)('chauffeur@depot.test', 'driver', $etag);

    expect($response->json('snapshotsUnchanged'))->toBeTrue()->and($response->json('etag'))->toBe($etag)
        // Un objet vide, pas une liste : l'appareil lit `upserts` comme un dictionnaire.
        ->and($response->getContent())->toContain('"upserts":{}')
        ->and($response->json('tombstones'))->toBe([]);
});

it('rend la réponse complète dès qu’un instantané change, et une autre empreinte', function (string $change): void {
    $who = in_array($change, ['arrêt', 'activité'], true) ? 'chauffeur@depot.test' : 'agent@depot.test';
    $scope = $who === 'agent@depot.test' ? $this->depotScope : 'driver';
    $etag = ($this->pull)($who, $scope)->json('etag');

    match ($change) {
        'tournée' => $this->s->tour->update(['tour_number' => 'T-RENOMMEE']),
        'ligne' => ($this->s->line)('B-2')->forceFill(['status' => 'prepared'])->save(),
        'emplacement' => StockLocation::factory()->create(['depot_id' => $this->depot->id, 'status' => 'active']),
        'référentiel' => Status::where('source', 'reception')->where('code', 'closed')->sole()->update(['label' => 'Fermée pour de bon']),
        'arrêt' => TourStop::where('tour_id', $this->s->tour->id)->sole()->update(['status' => TourStopStatus::ARRIVED]),
        'activité' => DriverActivities::make($this->s->driver, 'break', now()->subMinutes(5)),
    };

    $next = ($this->pull)($who, $scope, $etag)->json();

    expect($next['etag'])->not->toBe($etag)->and($next)->not->toHaveKey('snapshotsUnchanged')
        ->and($next['upserts'])->toHaveKey($scope === 'driver' ? 'tourStops' : 'tourPackages')
        ->and($next)->toHaveKey('referentials');
})->with(['tournée', 'ligne', 'emplacement', 'référentiel', 'arrêt', 'activité']);

it('ne fait pas varier l’empreinte avec le temps', function (): void {
    $depot = ($this->pull)('agent@depot.test', $this->depotScope)->json('etag');
    $driver = ($this->pull)('chauffeur@depot.test', 'driver')->json('etag');

    Carbon::setTestNow(now()->addHours(2));

    expect(($this->pull)('agent@depot.test', $this->depotScope)->json('etag'))->toBe($depot)
        ->and(($this->pull)('chauffeur@depot.test', 'driver')->json('etag'))->toBe($driver);
});

it('rend tout quand l’empreinte reçue est inconnue', function (): void {
    $next = ($this->pull)('agent@depot.test', $this->depotScope, 'empreinte-perimee')->json();

    expect($next)->not->toHaveKey('snapshotsUnchanged')->and($next['upserts'])->toHaveKey('tours');
});
