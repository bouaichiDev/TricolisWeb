<?php

declare(strict_types=1);

namespace App\Modules\Receptions\Actions;

use App\Modules\Agencies\Models\Depot;
use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Organizations\Models\OrganizationUser;
use App\Modules\Receptions\Models\DepotUser;
use App\Shared\Enums\UserStatus;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Rattache un membre de l'organisation à un dépôt, au back-office.
 *
 * Le membre doit appartenir à l'organisation du dépôt ; un rattachement
 * existant est refusé plutôt que dupliqué.
 */
final readonly class AssignDepotUser
{
    public function __construct(private WriteAuditLog $audit) {}

    public function execute(Depot $depot, string $organizationUserId, AuditContext $context): DepotUser
    {
        return DB::transaction(function () use ($depot, $organizationUserId, $context): DepotUser {
            $member = OrganizationUser::where('organization_id', $context->organizationId)->whereKey($organizationUserId)
                ->where('status', UserStatus::ACTIVE->value)->first()
                ?? $this->fail('Ce membre n’appartient pas à votre organisation ou n’est pas actif.');

            // L'index unique tranche entre deux rattachements simultanés.
            $link = DepotUser::createOrFirst(['organization_user_id' => $member->id, 'depot_id' => $depot->id]);

            if (! $link->wasRecentlyCreated) {
                $this->fail('Ce membre est déjà rattaché à ce dépôt.');
            }
            $this->audit->execute($context->organizationId, $context->user, 'depot_user.assigned', $link, null, $link->only(['organization_user_id', 'depot_id']), null, $context->ipAddress);

            return $link;
        });
    }

    private function fail(string $message): never
    {
        throw ValidationException::withMessages(['organizationUserId' => [$message]]);
    }
}
