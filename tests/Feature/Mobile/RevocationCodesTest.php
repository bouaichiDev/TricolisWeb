<?php

use App\Modules\Drivers\Models\Driver;
use App\Modules\Identity\Models\Permission;
use App\Modules\Identity\Models\RolePermission;
use App\Modules\Mobile\Models\MobileDevice;
use App\Modules\Organizations\Models\Organization;
use App\Modules\Organizations\Models\OrganizationUser;
use App\Modules\Receptions\Models\DepotUser;
use App\Shared\Enums\OrganizationStatus;
use App\Shared\Enums\UserStatus;
use Tests\Support\MobileUsers;
use Tests\Support\ProviderPortal;

/**
 * Un 403 n'efface rien sur l'appareil s'il ne porte pas un code explicite : un proxy peut en répondre un. Chaque
 * chemin qui dit « accès fermé » (`access_revoked`) ou « périmètre retiré » (`scope_revoked`) doit donc le porter.
 */
beforeEach(function (): void {
    $this->seed();
    $this->org = authOrganization();
    [$this->agent, $this->depot] = MobileUsers::depotAgent($this->org);
    [$this->chauffeur, $this->driver] = MobileUsers::driver($this->org);
    $this->headers = MobileUsers::headers($this, 'agent@depot.test');
    $this->as = function (array $headers, string $url) {
        app('auth')->forgetGuards();

        return $this->withHeaders($headers)->getJson('/api/v1/mobile/'.$url);
    };
    $this->scope = "scope=depot:{$this->depot->id}";
});

it('porte access_revoked sur me, bootstrap et changes quand un maillon tombe', function (string $link, string $route): void {
    ($this->as)($this->headers, 'auth/me')->assertOk();
    match ($link) {
        'appareil révoqué' => MobileDevice::query()->update(['revoked_at' => now()]),
        'compte désactivé' => $this->agent->user->update(['status' => UserStatus::DISABLED]),
        'appartenance inactive' => OrganizationUser::whereKey($this->agent->id)->update(['status' => UserStatus::DISABLED->value]),
        'organisation suspendue' => Organization::whereKey($this->org->id)->update(['status' => OrganizationStatus::SUSPENDED->value]),
        'permission mobile retirée' => RolePermission::whereIn('role_id', $this->agent->roles->pluck('id'))
            ->where('permission_id', Permission::where('code', 'mobile.depot.access')->value('id'))->delete(),
    };

    $url = match ($route) {
        'me' => 'auth/me',
        'bootstrap' => "sync/bootstrap?{$this->scope}",
        'changes' => "sync/changes?{$this->scope}&since=x",
    };

    ($this->as)($this->headers, $url)->assertForbidden()->assertJsonPath('code', 'access_revoked');
})->with(['appareil révoqué', 'compte désactivé', 'appartenance inactive', 'organisation suspendue', 'permission mobile retirée'])
    ->with(['me', 'bootstrap', 'changes']);

it('porte access_revoked sur un jeton qui n’est pas un jeton mobile', function (): void {
    ($this->as)(ProviderPortal::bearer(ProviderPortal::internalToken(authUser())), 'auth/me')->assertForbidden()->assertJsonPath('code', 'access_revoked');
});

it('porte scope_revoked sur bootstrap et changes quand un dépôt n’est plus servi', function (string $route): void {
    ($this->as)($this->headers, "sync/bootstrap?{$this->scope}")->assertOk();
    DepotUser::where('organization_user_id', $this->agent->id)->delete();

    $url = $route === 'bootstrap' ? "sync/bootstrap?{$this->scope}" : "sync/changes?{$this->scope}&since=x";

    ($this->as)($this->headers, $url)->assertForbidden()->assertJsonPath('code', 'scope_revoked');
})->with(['bootstrap', 'changes']);

it('porte scope_revoked quand la fiche chauffeur n’est plus liée au compte', function (): void {
    $headers = MobileUsers::headers($this, 'chauffeur@depot.test');
    ($this->as)($headers, 'sync/bootstrap?scope=driver')->assertOk();
    Driver::whereKey($this->driver->id)->update(['user_id' => null]);

    ($this->as)($headers, 'sync/bootstrap?scope=driver')->assertForbidden()->assertJsonPath('code', 'scope_revoked');
});

it('ne dit rien de révoqué pour un droit métier manquant sur l’étiquette : un refus sans code est temporaire', function (): void {
    RolePermission::whereIn('role_id', $this->agent->roles->pluck('id'))->where('permission_id', Permission::where('code', 'packages.store')->value('id'))->delete();

    $response = ($this->as)($this->headers, 'packages/01JZZZZZZZZZZZZZZZZZZZZZZZ/label?format=pdf&depotId='.$this->depot->id)->assertForbidden();

    expect($response->json('code'))->toBeNull();
});
