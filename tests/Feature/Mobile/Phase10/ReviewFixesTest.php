<?php

use App\Modules\Customers\Models\Customer;
use App\Modules\Identity\Models\Permission;
use App\Modules\Identity\Models\Role;
use App\Modules\Identity\Models\RolePermission;
use App\Modules\Organizations\Models\Organization;
use Database\Seeders\DemoMobileSeeder;
use Illuminate\Support\Facades\Route;
use Tests\Support\MobileTours;
use Tests\Support\MobileUsers;
use Tests\Support\Receptions;

/**
 * Relecture de la phase 10 : droit de voir les réceptions dans le flux, erreurs de l'API mobile, barrière du semis de
 * démonstration, rôles mobiles à la naissance d'une organisation.
 */
beforeEach(function (): void {
    $this->seed();
    $this->org = authOrganization();
});

describe('receptions.view dans le flux du dépôt', function (): void {
    beforeEach(function (): void {
        [$this->agent, $this->depot] = MobileUsers::depotAgent($this->org);
        $customer = Customer::factory()->create(['organization_id' => $this->org->id, 'code' => 'ikea']);
        Receptions::reception($customer, $this->depot, '45879', ['B-1']);
        $this->pull = function (string $route, string $suffix = '') {
            app('auth')->forgetGuards();

            return $this->withHeaders(MobileUsers::headers($this, 'agent@depot.test'))->getJson("/api/v1/mobile/sync/{$route}?scope=depot:{$this->depot->id}{$suffix}");
        };
        $this->withdraw = function (): void {
            RolePermission::whereIn('role_id', Role::where('organization_id', $this->org->id)->where('code', 'DEPOT_AGENT')->pluck('id'))
                ->where('permission_id', Permission::where('code', 'receptions.view')->value('id'))->delete();
        };
    });

    it('sert réceptions et stock à qui a le droit', function (): void {
        $first = ($this->pull)('bootstrap')->assertOk();
        expect($first->json('entities.receptions'))->toHaveCount(1)
            ->and($first->json('entities.receptionPackages'))->toHaveCount(1)
            ->and($first->json('next'))->not->toBeNull();
    });

    it('ne sert ni réception ni stock sans le droit, au téléchargement initial et au différé', function (): void {
        ($this->withdraw)();

        $first = ($this->pull)('bootstrap')->assertOk();

        expect($first->json('entities.receptions'))->toBe([])
            ->and($first->json('entities.receptionPackages'))->toBe([])
            ->and($first->json('complete'))->toBeTrue()
            ->and($first->json('next'))->toBeNull();
        expect(($this->pull)('bootstrap', '&after=packages:')->assertOk()->json('entities.packages'))->toBe([]);

        $changes = ($this->pull)('changes', '&since='.urlencode($first->json('cursor')))->assertOk();

        expect($changes->json('upserts.receptions'))->toBe([])
            ->and($changes->json('upserts.receptionPackages'))->toBe([])
            ->and($changes->json('upserts.packages'))->toBe([])
            ->and($changes->json('tombstones'))->toBe([]);
    });

    it('garde les emplacements et les tournées, qui ne dépendent pas de ce droit', function (): void {
        MobileTours::tour($this->depot, 'T-JOUR');
        ($this->withdraw)();

        $first = ($this->pull)('bootstrap')->assertOk();

        expect($first->json('entities'))->toHaveKeys(['stockLocations', 'tours', 'tourPackages', 'tourReturns']);
    });
});

describe('erreurs de l’API mobile', function (): void {
    beforeEach(fn () => config(['app.debug' => true]));

    it('rend une panne sans SQL ni trace, même en débogage', function (): void {
        Route::middleware('api')->get('api/v1/mobile/__boom', static fn () => throw new RuntimeException('SQLSTATE[HY000] [2002] Connection refused to 10.0.0.5'));

        $response = $this->getJson('/api/v1/mobile/__boom')->assertStatus(500);

        expect($response->json('message'))->toStartWith('Une erreur interne est survenue')
            ->and($response->getContent())->not->toContain('SQLSTATE')
            ->and($response->json())->not->toHaveKey('trace');
    });

    it('ne nomme pas la classe d’une ressource introuvable', function (): void {
        Route::middleware('api')->get('api/v1/mobile/__missing', static fn () => Organization::findOrFail('nowhere'));

        $response = $this->getJson('/api/v1/mobile/__missing')->assertNotFound();

        expect($response->json('message'))->toBe('Ressource introuvable.');
    });

    it('garde intacts les refus que l’application lit : 403 scope_revoked, access_revoked, 422 et 401', function (): void {
        [, $depot] = MobileUsers::depotAgent($this->org);
        $headers = MobileUsers::headers($this, 'agent@depot.test');
        app('auth')->forgetGuards();

        // `scope_revoked` part par une HttpResponseException : une erreur « imprévue » pour qui ne regarde que le type.
        $this->withHeaders($headers)->getJson('/api/v1/mobile/sync/bootstrap?scope=depot:01JZZZZZZZZZZZZZZZZZZZZZZZ')->assertForbidden()->assertJsonPath('code', 'scope_revoked');
        app('auth')->forgetGuards();
        $this->withHeaders($headers)->getJson("/api/v1/mobile/sync/changes?scope=depot:{$depot->id}&since=x")->assertStatus(422);
        app('auth')->forgetGuards();
        $this->withHeaders(['Authorization' => 'Bearer inconnu'])->getJson('/api/v1/mobile/auth/me')->assertUnauthorized();
        MobileUsers::login($this, 'personne@depot.test')->assertUnprocessable();
    });
});

describe('barrière du semis de démonstration', function (): void {
    it('refuse quand la configuration dit production, quoi que dise --env', function (): void {
        // `--env=testing` change `app()->environment()`, pas la configuration chargée.
        app()->detectEnvironment(static fn () => 'testing');
        config(['app.env' => 'production']);

        expect(fn () => $this->seed(DemoMobileSeeder::class))->toThrow(RuntimeException::class, 'production');
    });

    it('refuse quand le fichier .env de l’installation dit production, même si .env.testing dit le contraire', function (): void {
        $root = sys_get_temp_dir().'/env-'.uniqid();
        mkdir($root);
        file_put_contents($root.'/.env', "APP_ENV=production\n");
        file_put_contents($root.'/.env.testing', "APP_ENV=testing\n");
        app()->useEnvironmentPath($root);

        try {
            expect(fn () => $this->seed(DemoMobileSeeder::class))->toThrow(RuntimeException::class, 'production');
        } finally {
            app()->useEnvironmentPath(base_path());
            unlink($root.'/.env');
            unlink($root.'/.env.testing');
            rmdir($root);
        }
    });

    it('refuse hors des environnements local et de test', function (): void {
        config(['app.env' => 'staging']);

        expect(fn () => $this->seed(DemoMobileSeeder::class))->toThrow(RuntimeException::class);
    });
});

it('pose les rôles mobiles à la création d’une organisation par la plateforme', function (): void {
    $admin = makePlatformAdmin(authUser());

    $id = $this->actingAs($admin)->postJson('/api/v1/organizations', ['code' => 'nouvelle', 'name' => 'Nouvelle'])->assertCreated()->json('data.id');

    expect(Role::where('organization_id', $id)->pluck('code')->all())->toContain('driver')->toContain('DEPOT_AGENT')
        ->and(Role::where('organization_id', $id)->where('code', 'driver')->sole()->permissions()->pluck('code')->sort()->values()->all())->toBe(['collections.declare', 'mobile.driver.access']);
});
