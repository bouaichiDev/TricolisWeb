<?php

declare(strict_types=1);

namespace App\Modules\Resources\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Resources\Models\ResourceCapacity;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;

/** Retire une capacité. */
final readonly class RemoveResourceCapacity
{
    public function __construct(private WriteAuditLog $audit) {}

    public function execute(ResourceCapacity $capacity, AuditContext $context): void
    {
        DB::transaction(function () use ($capacity, $context): void {
            $this->audit->execute($context->organizationId, $context->user, 'resource_capacity.removed', $capacity, $capacity->toArray(), null, null, $context->ipAddress);

            $capacity->delete();
        });
    }
}
