<?php

declare(strict_types=1);

namespace App\Modules\Resources\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Resources\Models\ResourceQualification;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;

/** Retire une attribution d'aptitude. */
final readonly class RevokeQualification
{
    public function __construct(private WriteAuditLog $audit) {}

    public function execute(ResourceQualification $grant, AuditContext $context): void
    {
        DB::transaction(function () use ($grant, $context): void {
            $this->audit->execute($context->organizationId, $context->user, 'resource_qualification.revoked', $grant, $grant->toArray(), null, null, $context->ipAddress);

            $grant->delete();
        });
    }
}
