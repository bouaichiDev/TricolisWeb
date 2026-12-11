<?php

use App\Modules\Identity\Models\Role;
use App\Modules\Identity\Services\EffectivePermissions;
use App\Modules\Identity\Services\PlatformAccess;
use App\Modules\Organizations\Models\Organization;
use App\Modules\Organizations\Models\OrganizationUser;
use App\Modules\PackageAnomalies\Models\PackageAnomaly;
use App\Policies\PackageAnomalyPolicy;
use App\Shared\Enums\OrganizationStatus;
use App\Shared\Enums\UserStatus;
use Illuminate\Support\Facades\Gate;
use Tests\Support\MobileUsers;

/**
 * Retirer un membre pose `status = disabled` sans toucher ses rôles ni ses jetons : l'accès au back-office tient donc
 * entièrement à la lecture de ce statut. Une appartenance fermée, un rôle inactif, une organisation suspendue ou
 * fermée n'ouvrent plus rien, propriétaire compris. Le compte plateforme, lui, doit pouvoir rouvrir une organisation.
 */
const MEMBER_ROUTES = ['/api/v1/package-anomalies', '/api/v1/package-anomalies/settings', '/api/v1/driver-activities/settings', '/api/v1/drivers'];

beforeEach(function (): void {
    $this->seed();
    $this->org = authOrganization();
    $this->membership = MobileUsers::member($this->org, 'DEPOT_AGENT', 'membre@back.test');
    $this->role = organizationRole($this->org, 'back-office');
    givePermissions($this->role, ['packages.view_anomalies', 'drivers.view']);
    giveRoles($this->org->id, $this->membership->user_id, [$this->role]);
    $this->user = $this->membership->user;
    $this->get = fn (string $url, ?string $organizationId = null) => $this->actingAs($this->user)
        ->withHeaders(['X-Organization-Id' => $organizationId ?? $this->org->id])->getJson($url);
});

it('ouvre les routes à un membre actif d’une organisation ouverte, en attente comprise', function (string $status): void {
    Organization::whereKey($this->org->id)->update(['status' => $status]);

    foreach (MEMBER_ROUTES as $route) {
        ($this->get)($route)->assertOk();
    }
})->with(['active', 'pending']);

it('ferme toutes les routes dès que l’appartenance ou l’organisation tombe', function (string $case): void {
    match ($case) {
        'retiré par le contrôleur' => $this->actingAs(authUser())->withHeaders(['X-Organization-Id' => $this->org->id])
            ->deleteJson("/api/v1/organization-users/{$this->membership->id}")->assertNoContent(),
        'appartenance désactivée' => $this->membership->update(['status' => UserStatus::DISABLED]),
        'appartenance suspendue' => $this->membership->update(['status' => UserStatus::SUSPENDED]),
        'appartenance invitée' => $this->membership->update(['status' => UserStatus::INVITED]),
        'organisation suspendue' => Organization::whereKey($this->org->id)->update(['status' => OrganizationStatus::SUSPENDED->value]),
        'organisation fermée' => Organization::whereKey($this->org->id)->update(['status' => OrganizationStatus::CLOSED->value]),
    };
    app('auth')->forgetGuards();

    foreach (MEMBER_ROUTES as $route) {
        ($this->get)($route)->assertForbidden();
    }
    expect($this->membership->fresh()->roles()->count())->toBe(1);
})->with(['retiré par le contrôleur', 'appartenance désactivée', 'appartenance suspendue', 'appartenance invitée', 'organisation suspendue', 'organisation fermée']);

it('ne compte plus la permission portée par un rôle inactif, sans fermer l’organisation', function (): void {
    Role::whereKey($this->role->id)->update(['status' => 'inactive']);

    foreach (MEMBER_ROUTES as $route) {
        ($this->get)($route)->assertForbidden();
    }
    ($this->get)('/api/v1/organizations/'.$this->org->id)->assertOk();
    expect(EffectivePermissions::for($this->user->id, $this->org->id)->allows('drivers.view'))->toBeFalse();
});

it('ne laisse pas passer un propriétaire retiré ou dont l’organisation est fermée', function (string $case): void {
    $this->membership->update(['is_owner' => true]);
    ($this->get)('/api/v1/drivers')->assertOk();

    match ($case) {
        'retiré' => $this->membership->update(['status' => UserStatus::DISABLED]),
        'suspendue' => Organization::whereKey($this->org->id)->update(['status' => OrganizationStatus::SUSPENDED->value]),
    };

    ($this->get)('/api/v1/drivers')->assertForbidden();
    expect(EffectivePermissions::for($this->user->id, $this->org->id)->allows('drivers.view'))->toBeFalse();
})->with(['retiré', 'suspendue']);

it('applique la même règle aux politiques appelées hors du groupe organisation', function (): void {
    $anomaly = (new PackageAnomaly)->forceFill(['organization_id' => $this->org->id]);
    expect(app(PackageAnomalyPolicy::class)->view($this->user, $anomaly))->toBeTrue();

    $this->membership->update(['status' => UserStatus::DISABLED]);

    expect(app(PackageAnomalyPolicy::class)->view($this->user, $anomaly))->toBeFalse()
        ->and(Gate::forUser($this->user)->allows('view', $this->org))->toBeFalse();
    ($this->get)('/api/v1/organizations/'.$this->org->id)->assertForbidden();
});

it('retire de auth/me et de la liste des organisations ce qui n’ouvre plus rien', function (): void {
    $other = Organization::factory()->create(['status' => OrganizationStatus::SUSPENDED->value]);
    OrganizationUser::create(['organization_id' => $other->id, 'user_id' => $this->user->id, 'status' => 'active', 'is_primary' => false]);
    Role::whereKey($this->role->id)->update(['status' => 'inactive']);

    $me = $this->actingAs($this->user)->getJson('/api/v1/auth/me')->assertOk();
    expect(collect($me->json('data.user.organizations'))->pluck('id')->all())->toBe([$this->org->id])
        ->and($me->json('data.user.organizations.0.roles'))->toBe([])
        ->and($me->json('data.user.organizations.0.permissions'))->toBe([]);
    $list = $this->actingAs($this->user)->getJson('/api/v1/organizations')->assertOk();
    expect(collect($list->json('data'))->pluck('id')->all())->toBe([$this->org->id]);

    $this->membership->update(['status' => UserStatus::DISABLED]);

    expect($this->actingAs($this->user)->getJson('/api/v1/auth/me')->json('data.user.organizations'))->toBe([])
        ->and($this->actingAs($this->user)->getJson('/api/v1/organizations')->json('data'))->toBe([]);
});

it('garde le compte plateforme d’une organisation suspendue, qui peut la rouvrir', function (): void {
    $admin = authUser();
    makePlatformAdmin($admin);
    Organization::whereKey($this->org->id)->update(['status' => OrganizationStatus::SUSPENDED->value]);

    expect(app(PlatformAccess::class)->isPlatformAdmin($admin))->toBeTrue();
    $roles = collect($this->actingAs($admin)->getJson('/api/v1/auth/me')->json('data.user.organizations'))->flatMap(fn (array $membership) => $membership['roles']);
    expect($roles->pluck('scope')->all())->toContain('platform');

    $this->actingAs($admin)->patchJson("/api/v1/organizations/{$this->org->id}", ['status' => 'active'])->assertOk();
    expect($this->org->fresh()->status)->toBe(OrganizationStatus::ACTIVE);
});

it('retire l’autorité plateforme portée par une appartenance fermée ou un rôle inactif', function (string $case): void {
    $admin = authUser();
    makePlatformAdmin($admin);
    expect(app(PlatformAccess::class)->isPlatformAdmin($admin))->toBeTrue();

    match ($case) {
        'appartenance' => OrganizationUser::where('user_id', $admin->id)->update(['status' => UserStatus::DISABLED->value]),
        'rôle' => Role::where('scope', 'platform')->update(['status' => 'inactive']),
    };

    expect(app(PlatformAccess::class)->isPlatformAdmin($admin))->toBeFalse()
        ->and(app(PlatformAccess::class)->hasPlatformPermission($admin, 'organizations.create'))->toBeFalse();
})->with(['appartenance', 'rôle']);

it('ne plafonne pas les droits délégables sur ce qu’un rôle inactif portait', function (): void {
    givePermissions($this->role, ['roles.view']);
    expect(app(PlatformAccess::class)->delegablePermissionCodes($this->user, $this->org->id))->toContain('roles.view');

    Role::whereKey($this->role->id)->update(['status' => 'inactive']);

    expect(app(PlatformAccess::class)->delegablePermissionCodes($this->user, $this->org->id))->toBe([]);
});
