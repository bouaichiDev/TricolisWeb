<?php

use App\Modules\Identity\Actions\ProvisionOrganization;
use App\Modules\Identity\Models\Role;
use App\Modules\Identity\Models\User;
use App\Modules\Mobile\Sync\Referentials;
use App\Modules\Organizations\Models\Organization;
use App\Modules\Statuses\Models\Status;
use App\Modules\Statuses\Services\ServiceLifecycle;
use App\Modules\Tours\Models\TourReturn;
use App\Shared\Database\MorphMap;
use Database\Seeders\ProductionSeeder;
use Database\Seeders\RoleSeeder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\Support\DriverActivities;
use Tests\Support\Mobile\SyncChain;
use Tests\Support\MobileUsers;

/**
 * Une base installée avec `ProductionSeeder` et rien d'autre : sans le semis de développement, l'application mobile
 * reçoit-elle tous ses codes, et les gestes de base passent-ils ? L'organisation naît comme en production
 * (`ProvisionOrganization`), avec le code qu'attendent les aides de test ; aucun compte de démonstration n'existe.
 */
beforeEach(function (): void {
    $this->seed(ProductionSeeder::class);
    $this->provision = fn () => app(ProvisionOrganization::class)->execute([
        'firstName' => 'Première', 'lastName' => 'Administratrice', 'email' => 'owner@transporteur.test', 'password' => MobileUsers::PASSWORD,
        'organization' => ['name' => 'Transporteur réel', 'code' => 'tricolis-dev'],
    ]);
    $this->codes = fn (string $source): array => Status::where('source', $source)->where('active', true)->pluck('code')->all();
});

it('ne sème aucun compte ni aucune organisation', function (): void {
    expect(User::count())->toBe(0)->and(Organization::count())->toBe(0);
});

it('sème chaque code que la configuration mobile attend', function (): void {
    $lines = [
        ...array_values((array) config('mobile.depot.preparation')), ...(array) config('mobile.depot.prepare_refused_targets'), ...(array) config('mobile.depot.prepare_refused_sources'),
        ...(array) config('mobile.depot.gone_statuses'), ...(array) config('mobile.depot.in_truck_statuses'), ...array_values((array) config('mobile.driver.loading')),
        config('mobile.driver.delivery.delivered'), ...(array) config('mobile.driver.delivery.outcomes'), ...(array) config('mobile.returns.returnable'),
        config('mobile.returns.unloaded'), config('mobile.returns.returned'),
    ];
    $services = [
        ...(array) config('mobile.driver.service_outcomes'), config('mobile.driver.service_started'), ...(array) config('mobile.driver.service_final'),
        ...(array) config('mobile.driver.completion.settled_services'), ...(array) config('mobile.driver.service_reasons'),
    ];
    $tours = [config('mobile.driver.depart_status'), config('mobile.driver.complete_status'), ...(array) config('mobile.returns.terminal_tour_statuses'), ...(array) config('mobile.returns.departed_tour_statuses')];

    expect(array_diff($lines, ($this->codes)(MorphMap::ORDER_SERVICE_PACKAGE)))->toBe([])
        ->and(array_diff($services, ($this->codes)(MorphMap::ORDER_SERVICE)))->toBe([])
        ->and(array_diff($tours, ($this->codes)(MorphMap::TOUR)))->toBe([])
        ->and(array_diff((array) config('mobile.depot.storable_location_statuses'), ($this->codes)(MorphMap::STOCK_LOCATION)))->toBe([])
        ->and(($this->codes)(MorphMap::RECEPTION))->toContain('expected', 'in_progress', 'partial', 'closed')
        ->and(($this->codes)(MorphMap::RECEPTION_PACKAGE))->toContain('pending', 'checked');
});

it('sert à l’application les transitions du départ, de la clôture et des prestations', function (): void {
    $served = app(Referentials::class)->all();
    $edge = static fn (string $source, string $from, string $to): bool => collect($served['transitions'])->contains(['source' => $source, 'from' => $from, 'to' => $to]);
    $plan = app(ServiceLifecycle::class)->plan();

    expect($edge(MorphMap::TOUR, 'planned', (string) config('mobile.driver.depart_status')))->toBeTrue()
        ->and($edge(MorphMap::TOUR, 'in_progress', (string) config('mobile.driver.complete_status')))->toBeTrue()
        ->and($plan['unknown'])->toBe([])
        ->and(collect($plan['transitions'])->where('exists', false)->all())->toBe([])
        ->and(collect($plan['reasons'])->where('required', false)->all())->toBe([])
        ->and($served['settings']['prepare']['targets'])->toContain('prepared', 'missing', 'damaged');
});

it('donne un statut par défaut aux réclamations, sans écraser un choix fait au back-office', function (): void {
    expect(Status::where('source', MorphMap::CLAIM)->where('is_default', true)->where('active', true)->count())->toBe(1);

    Status::where('source', MorphMap::CLAIM)->update(['label' => 'Choisi à l’écran', 'is_default' => false]);
    Status::create(['source' => MorphMap::CLAIM, 'code' => 'nouvelle', 'status' => 2, 'label' => 'Nouvelle', 'position' => 5, 'is_default' => true, 'active' => true]);
    $this->seed(ProductionSeeder::class);

    expect(Status::where('source', MorphMap::CLAIM)->where('is_default', true)->pluck('code')->all())->toBe(['nouvelle'])
        ->and(Status::where('source', MorphMap::CLAIM)->where('code', 'open')->value('label'))->toBe('Choisi à l’écran');
});

it('rejoué, ne crée aucun doublon ni ne réécrit un réglage', function (): void {
    ($this->provision)();
    $this->seed(ProductionSeeder::class);
    $counts = static fn (): array => array_map(static fn (string $table): int => DB::table($table)->count(), ['statuses', 'status_transitions', 'permissions', 'roles', 'role_permissions', 'pricing_variables', 'user_roles']);
    $before = $counts();
    Status::where('source', MorphMap::ORDER_SERVICE_PACKAGE)->where('code', 'prepared')->update(['label' => 'Réglé à l’écran']);

    $this->seed(ProductionSeeder::class);

    expect($counts())->toBe($before)
        ->and(Status::where('source', MorphMap::ORDER_SERVICE_PACKAGE)->where('code', 'prepared')->value('label'))->toBe('Réglé à l’écran');
});

it('ouvre au dépôt et au chauffeur une organisation née après l’installation, une fois le semis rejoué', function (): void {
    ['organization' => $organization] = ($this->provision)();
    $this->seed(ProductionSeeder::class);

    expect(Role::where('organization_id', $organization->id)->whereIn('code', [RoleSeeder::DEPOT_AGENT_CODE, RoleSeeder::DRIVER_CODE])->count())->toBe(2);
    MobileUsers::depotAgent($organization);
    MobileUsers::driver($organization, 'driver@depot.test');

    expect(MobileUsers::login($this, 'agent@depot.test')->assertOk()->json('data.spaces'))->toBe(['depot'])
        ->and(MobileUsers::login($this, 'driver@depot.test')->assertOk()->json('data.spaces'))->toContain('driver');
});

it('déroule toute la chaîne mobile sur cette seule base, réclamation et temps de travail compris', function (): void {
    ($this->provision)();
    $this->seed(ProductionSeeder::class);
    $c = SyncChain::start($this);
    $accepted = static fn (array $results) => expect($results)->each(fn ($result) => $result->result->toBe('accepted', json_encode($result->value)));

    $accepted($c->push('depot', [$c->check('C-1'), $c->check('C-2')]));
    $accepted($c->push('depot', [$c->prepare('C-1'), $c->prepare('C-2')]));
    $accepted($c->push('driver', [$c->load('C-1'), $c->load('C-2'), $c->depart()]));
    $accepted($c->push('driver', [$c->arrive(), $c->deliver('C-1'), $c->deliver('C-2', 'refused', 'Carton abîmé'), $c->proof()]));
    $accepted($c->push('driver', [$c->operation('tour.claim.create', ['orderServiceId' => $c->service->id, 'claimType' => 'missing', 'description' => 'Visserie absente'])]));
    $accepted($c->push('driver', [$c->closeService(), $c->completeStop()]));
    $accepted($c->push('driver', [$c->unload('C-2'), $c->submitReturn()]));
    $accepted($c->push('depot', [$c->confirm('C-2'), $c->closeReturn()]));
    $accepted($c->push('driver', [
        DriverActivities::operation('driver.activity.start', now()->subMinutes(30)->toIso8601String(), ['activityId' => (string) Str::uuid(), 'type' => 'work']),
    ]));

    expect($c->line('C-1')->status)->toBe('delivered')->and($c->line('C-2')->status)->toBe('returned')
        ->and(TourReturn::sole()->reconciled_at)->not->toBeNull();
});

it('donne les rôles mobiles à une organisation née en production, sans rejouer les seeders', function (): void {
    ['organization' => $organization] = ($this->provision)();
    $permissions = static fn (string $code): array => Role::where('organization_id', $organization->id)->where('code', $code)->sole()->permissions()->pluck('code')->sort()->values()->all();

    expect($permissions('driver'))->toBe(['collections.declare', 'mobile.driver.access'])
        ->and($permissions('DEPOT_AGENT'))->toContain('mobile.depot.access', 'receptions.check', 'tours.prepare', 'tours.receive_returns', 'packages.store');
});
