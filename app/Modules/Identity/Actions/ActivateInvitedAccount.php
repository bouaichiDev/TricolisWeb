<?php

declare(strict_types=1);

namespace App\Modules\Identity\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Identity\Models\User;
use App\Modules\Organizations\Models\OrganizationUser;
use App\Shared\Enums\UserStatus;

/**
 * Ouvre un compte invité quand son mot de passe est posé : par la personne avec le lien reçu, ou par un responsable.
 * Sans cela, un chauffeur créé au back-office ne pourrait se connecter nulle part (`UserStatus::allowsLogin`).
 *
 * Seul `invited` s'ouvre : un compte ou une appartenance désactivés le restent, une réinitialisation ne les rouvre
 * pas. `$organizationId` borne le geste d'un responsable à son organisation.
 */
final readonly class ActivateInvitedAccount
{
    public function __construct(private WriteAuditLog $audit) {}

    public function execute(User $user, ?string $organizationId = null): void
    {
        if ($user->status === UserStatus::INVITED) {
            $user->forceFill(['status' => UserStatus::ACTIVE])->save();
        }
        if ($user->status !== UserStatus::ACTIVE) {
            return;
        }

        $invited = OrganizationUser::where('user_id', $user->id)->where('status', UserStatus::INVITED->value)
            ->when($organizationId !== null, static fn ($memberships) => $memberships->where('organization_id', $organizationId))->get();

        foreach ($invited as $membership) {
            $membership->update(['status' => UserStatus::ACTIVE]);
            $this->audit->execute($membership->organization_id, $user, 'organization_user.activated', $membership,
                ['status' => UserStatus::INVITED->value], ['status' => UserStatus::ACTIVE->value]);
        }
    }
}
