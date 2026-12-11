<?php

declare(strict_types=1);

namespace App\Modules\Receptions\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Receptions\Models\DepotUser;
use App\Shared\Support\AuditContext;

/** Retire le rattachement d'un membre à un dépôt ; effet à sa requête suivante. */
final readonly class RemoveDepotUser
{
    public function __construct(private WriteAuditLog $audit) {}

    public function execute(DepotUser $link, AuditContext $context): void
    {
        $this->audit->execute($context->organizationId, $context->user, 'depot_user.removed', $link, $link->only(['organization_user_id', 'depot_id']), null, null, $context->ipAddress);
        $link->delete();
    }
}
