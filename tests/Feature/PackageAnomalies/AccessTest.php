<?php

use App\Modules\Identity\Models\Role;
use App\Modules\Identity\Models\User;
use App\Modules\Organizations\Models\Organization;
use App\Modules\Organizations\Models\OrganizationUser;
use App\Modules\PackageAnomalies\Models\PackageAnomaly;
use App\Modules\Stock\Models\StockLocation;
use Database\Seeders\RoleSeeder;
use Illuminate\Support\Carbon;
use Tests\Support\PackageAnomalies;

/**
 * Trois permissions : voir, gérer (ouvrir, noter, retrouver), régulariser. Une
 * anomalie d'une autre organisation n'existe pas : 404, jamais 403.
 */
beforeEach(function (): void {
    $this->seed();
    $this->s = PackageAnomalies::scenario($this);
    $this->packageId = ($this->s->package)('B-2')->id;
    $this->anomalyId = PackageAnomalies::admin()->postJson('/api/v1/package-anomalies', ['packageId' => $this->packageId, 'type' => 'missing', 'reason' => 'Inventaire'])->assertCreated()->json('data.id');
});

it('refuse tout sans packages.view_anomalies, y compris la recherche de colis', function (): void {
    $client = PackageAnomalies::memberWith(['packages.view']);

    $client->getJson('/api/v1/package-anomalies')->assertForbidden();
    $client->getJson('/api/v1/package-anomalies/settings')->assertForbidden();
    $client->getJson("/api/v1/package-anomalies/{$this->anomalyId}")->assertForbidden();
    $client->getJson('/api/v1/package-anomalies/packages?search=B-2')->assertForbidden();
    $client->getJson("/api/v1/package-anomalies/{$this->anomalyId}/locations")->assertForbidden();
});

it('avec la seule lecture : voir, mais ni ouvrir, ni noter, ni retrouver, ni régulariser', function (): void {
    $client = PackageAnomalies::memberWith(['packages.view_anomalies']);

    $client->getJson('/api/v1/package-anomalies')->assertOk();
    $client->getJson("/api/v1/package-anomalies/{$this->anomalyId}")->assertOk();
    $client->postJson('/api/v1/package-anomalies', ['packageId' => $this->packageId, 'type' => 'damaged', 'reason' => 'x'])->assertForbidden();
    $client->postJson("/api/v1/package-anomalies/{$this->anomalyId}/notes", ['note' => 'x'])->assertForbidden();
    $client->postJson("/api/v1/package-anomalies/{$this->anomalyId}/found", ['reason' => 'x'])->assertForbidden();
    $client->postJson("/api/v1/package-anomalies/{$this->anomalyId}/regularize", ['reason' => 'x'])->assertForbidden();
});

it('gérer ne donne pas le droit de régulariser, ni l’inverse', function (): void {
    $manager = PackageAnomalies::memberWith(['packages.view_anomalies', 'packages.manage_anomalies']);
    $manager->postJson("/api/v1/package-anomalies/{$this->anomalyId}/notes", ['note' => 'Enquête'])->assertCreated();
    $manager->postJson("/api/v1/package-anomalies/{$this->anomalyId}/regularize", ['reason' => 'x'])->assertForbidden();

    $regularizer = PackageAnomalies::memberWith(['packages.view_anomalies', 'packages.regularize_anomalies'], 'regularizer');
    $regularizer->postJson("/api/v1/package-anomalies/{$this->anomalyId}/notes", ['note' => 'x'])->assertForbidden();
    $regularizer->postJson("/api/v1/package-anomalies/{$this->anomalyId}/regularize", ['reason' => 'Perdu'])->assertOk();
});

it('l’agent de dépôt et le chauffeur n’ont aucun droit sur ces écrans ; le rôle admin les a tous', function (): void {
    $role = fn (string $code) => Role::where('organization_id', $this->s->org->id)->where('code', $code)->firstOrFail()->permissions->pluck('code');

    expect($role(RoleSeeder::DEPOT_AGENT_CODE))->not->toContain('packages.view_anomalies')
        ->and($role(RoleSeeder::DRIVER_CODE))->not->toContain('packages.view_anomalies')
        ->and($role('admin'))->toContain('packages.view_anomalies', 'packages.manage_anomalies', 'packages.regularize_anomalies');
});

it('n’affiche l’entrée de menu qu’avec packages.view_anomalies', function (): void {
    $codes = fn ($client): array => menuCodesOf($client->getJson('/api/v1/menu')->assertOk()->json('data'));

    expect($codes(PackageAnomalies::memberWith(['packages.view'], 'sans-droit')))->not->toContain('package-anomalies')
        ->and($codes(PackageAnomalies::memberWith(['packages.view_anomalies'], 'avec-droit')))->toContain('package-anomalies');
});

it('une anomalie d’une autre organisation n’existe pas, et ne paraît pas dans la liste', function (): void {
    $other = Organization::factory()->create();
    $owner = User::factory()->create();
    OrganizationUser::create(['organization_id' => $other->id, 'user_id' => $owner->id, 'is_owner' => true, 'status' => 'active']);
    app('auth')->forgetGuards();
    $client = $this->actingAs($owner, 'sanctum')->withHeaders(['X-Organization-Id' => $other->id]);

    expect($client->getJson('/api/v1/package-anomalies')->assertOk()->json('data'))->toBe([]);
    $client->getJson("/api/v1/package-anomalies/{$this->anomalyId}")->assertNotFound();
    $client->postJson("/api/v1/package-anomalies/{$this->anomalyId}/notes", ['note' => 'x'])->assertNotFound();
    $client->postJson("/api/v1/package-anomalies/{$this->anomalyId}/found", ['reason' => 'x'])->assertNotFound();
    expect($client->getJson('/api/v1/package-anomalies/packages?search=B-2')->assertOk()->json('data'))->toBe([]);
});

it('cherche par code-barres, référence ou numéro de commande, filtre par statut, type, dépôt, tournée, période', function (): void {
    PackageAnomalies::closeWithMissing($this, $this->s);
    $missing = PackageAnomaly::where('package_id', ($this->s->package)('B-1')->id)->sole();
    ($this->s->package)('B-1')->update(['reference' => 'REF-XY']);
    $number = ($this->s->package)('B-1')->order->order_number;
    $old = PackageAnomaly::whereKey($this->anomalyId)->firstOrFail();
    $old->forceFill(['opened_at' => Carbon::parse('2020-01-15 10:00:00'), 'depot_id' => null])->save();
    $ids = fn (string $query) => collect(PackageAnomalies::admin()->getJson("/api/v1/package-anomalies?{$query}")->assertOk()->json('data'))->pluck('id')->all();

    expect($ids('search=B-1'))->toBe([$missing->id])
        ->and($ids('search=REF-XY'))->toBe([$missing->id])
        ->and($ids('search='.$number))->toContain($missing->id)
        ->and($ids('status=open&type=missing&tourId='.$this->s->tour->id))->toBe([$missing->id])
        ->and($ids('depotId='.$this->s->tour->depot_id))->toBe([$missing->id])
        ->and($ids('from=2020-01-01&to=2020-01-31'))->toBe([$old->id])
        ->and($ids('source=manual'))->toBe([$old->id])
        ->and($ids('status=found'))->toBe([]);
    PackageAnomalies::admin()->getJson('/api/v1/package-anomalies?type=inconnu')->assertUnprocessable();
    PackageAnomalies::admin()->getJson('/api/v1/package-anomalies?perPage=1')->assertOk()->assertJsonPath('meta.perPage', 1);
});

it('expose les réglages sans code en dur côté écran, et cherche un colis à signaler', function (): void {
    $settings = PackageAnomalies::admin()->getJson('/api/v1/package-anomalies/settings')->assertOk()->json('data');

    expect(collect($settings['statuses'])->pluck('code')->all())->toBe(['open', 'investigating', 'regularization_pending', 'found', 'regularized'])
        ->and(collect($settings['statuses'])->where('final', true)->pluck('code')->values()->all())->toBe(['found', 'regularized'])
        ->and(collect($settings['types'])->pluck('code')->all())->toBe(['missing', 'damaged', 'reappeared'])
        ->and(collect($settings['manualTypes'])->pluck('code')->all())->toBe(['missing', 'damaged'])
        ->and($settings['conditions'])->toContain(['code' => 'ok', 'label' => 'Bon état'])
        ->and($settings['depots'])->toBe([['id' => $this->s->tour->depot_id, 'name' => $this->s->tour->depot->name]])
        ->and($settings['tours'])->toBe([]);

    $rows = PackageAnomalies::admin()->getJson('/api/v1/package-anomalies/packages?search=B-2')->assertOk()->json('data');
    expect($rows[0])->toMatchArray(['id' => $this->packageId, 'barcode' => 'B-2', 'hasOpenAnomaly' => true]);
    PackageAnomalies::admin()->getJson('/api/v1/package-anomalies/packages')->assertUnprocessable();
});

it('propose aux filtres les tournées qui ont une anomalie, et seulement celles de l’organisation', function (): void {
    PackageAnomalies::closeWithMissing($this, $this->s);

    expect(PackageAnomalies::admin()->getJson('/api/v1/package-anomalies/settings')->assertOk()->json('data.tours'))
        ->toBe([['id' => $this->s->tour->id, 'tourNumber' => 'T-MOI']]);
});

it('propose les emplacements du dépôt de l’anomalie', function (): void {
    PackageAnomalies::closeWithMissing($this, $this->s);
    $anomaly = PackageAnomaly::where('package_id', ($this->s->package)('B-1')->id)->sole();
    $here = StockLocation::factory()->forDepot($this->s->tour->depot)->create(['location_code' => 'Z-01']);
    StockLocation::factory()->create(['location_code' => 'AILLEURS']);

    $rows = PackageAnomalies::admin()->getJson("/api/v1/package-anomalies/{$anomaly->id}/locations")->assertOk()->json('data');

    expect(collect($rows)->pluck('id')->all())->toContain($here->id)->and(collect($rows)->pluck('code')->all())->not->toContain('AILLEURS');
});
