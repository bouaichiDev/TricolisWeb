<?php

use App\Modules\Audit\Models\AuditLog;
use App\Modules\Identity\Actions\ActivateInvitedAccount;
use App\Modules\Identity\Models\User;
use App\Modules\Organizations\Models\Organization;
use App\Modules\Organizations\Models\OrganizationUser;
use App\Shared\Enums\UserStatus;
use Illuminate\Support\Facades\Password;
use Tests\Support\MobileUsers;

/**
 * Un compte invité (chauffeur créé au back-office, membre ajouté à une organisation) n'a pas de mot de passe connu :
 * le poser prouve que la personne a reçu le lien, et ouvre son accès. Sans cela, il ne peut se connecter nulle part.
 */
beforeEach(function (): void {
    $this->seed();
    $this->organization = Organization::where('code', 'tricolis-dev')->sole();
    $this->invite = function (Organization $organization, ?User $user = null, string $status = 'invited'): OrganizationUser {
        $user ??= User::factory()->create(['status' => UserStatus::INVITED]);

        return OrganizationUser::create(['organization_id' => $organization->id, 'user_id' => $user->id, 'status' => $status]);
    };
    $this->reset = fn (User $user) => $this->postJson('/api/v1/auth/reset-password', [
        'email' => $user->email, 'token' => Password::createToken($user), 'password' => MobileUsers::PASSWORD, 'password_confirmation' => MobileUsers::PASSWORD,
    ]);
});

it('ouvre le compte et son appartenance invitée quand la personne pose son mot de passe', function (): void {
    $membership = ($this->invite)($this->organization);

    ($this->reset)($membership->user)->assertOk();

    expect($membership->user->fresh()->status)->toBe(UserStatus::ACTIVE)
        ->and($membership->fresh()->status)->toBe(UserStatus::ACTIVE)
        ->and(AuditLog::where('action', 'organization_user.activated')->sole())
        ->organization_id->toBe($this->organization->id)
        ->entity_id->toBe($membership->id);
});

it('ne rouvre jamais un compte ni une appartenance désactivés', function (): void {
    $user = User::factory()->create(['status' => UserStatus::DISABLED]);
    $membership = ($this->invite)($this->organization, $user, 'disabled');

    ($this->reset)($user);

    expect($user->fresh()->status)->toBe(UserStatus::DISABLED)
        ->and($membership->fresh()->status)->toBe(UserStatus::DISABLED)
        ->and(AuditLog::where('action', 'organization_user.activated')->count())->toBe(0);
});

it('laisse l’appartenance désactivée d’une autre organisation fermée quand le compte s’active', function (): void {
    $other = Organization::factory()->create();
    $membership = ($this->invite)($this->organization);
    $closed = ($this->invite)($other, $membership->user, 'disabled');

    ($this->reset)($membership->user)->assertOk();

    expect($membership->fresh()->status)->toBe(UserStatus::ACTIVE)->and($closed->fresh()->status)->toBe(UserStatus::DISABLED);
});

it('un administrateur qui pose le mot de passe n’ouvre que l’appartenance de son organisation', function (): void {
    $other = Organization::factory()->create();
    $membership = ($this->invite)($this->organization);
    $elsewhere = ($this->invite)($other, $membership->user);

    app(ActivateInvitedAccount::class)->execute($membership->user, $this->organization->id);

    expect($membership->user->fresh()->status)->toBe(UserStatus::ACTIVE)
        ->and($membership->fresh()->status)->toBe(UserStatus::ACTIVE)
        ->and($elsewhere->fresh()->status)->toBe(UserStatus::INVITED);
});

it('ne fait rien à un compte déjà ouvert', function (): void {
    $member = MobileUsers::member($this->organization, 'driver', 'deja@ouvert.test');

    ($this->reset)($member->user)->assertOk();

    expect(AuditLog::where('action', 'organization_user.activated')->count())->toBe(0);
});

it('un chauffeur invité entre dans l’application mobile une fois son mot de passe posé, pas avant', function (): void {
    [$membership] = MobileUsers::driver($this->organization, 'nouveau@chauffeur.test');
    $membership->update(['status' => 'invited']);
    $membership->user->update(['status' => UserStatus::INVITED]);

    expect(MobileUsers::login($this, 'nouveau@chauffeur.test')->status())->toBeGreaterThanOrEqual(400);

    ($this->reset)($membership->user->fresh())->assertOk();

    MobileUsers::login($this, 'nouveau@chauffeur.test')->assertOk();
});
