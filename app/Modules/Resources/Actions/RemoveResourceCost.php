<?php

declare(strict_types=1);

namespace App\Modules\Resources\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Resources\Models\ResourceCost;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;

/** Retire un coût (suppression définitive, tracée dans l’audit). */
final readonly class RemoveResourceCost
{
    public function __construct(private WriteAuditLog $audit) {}

    public function execute(ResourceCost $cost, AuditContext $context): void
    {
        DB::transaction(function () use ($cost, $context): void {
            $this->audit->execute($context->organizationId, $context->user, 'resource.cost_removed', $cost, $cost->toArray(), null, null, $context->ipAddress);

            $cost->delete();
        });
    }
}
