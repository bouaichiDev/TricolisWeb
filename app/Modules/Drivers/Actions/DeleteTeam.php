<?php

declare(strict_types=1);

namespace App\Modules\Drivers\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Drivers\Models\Team;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;

/**
 * Supprime une équipe ; ses appartenances partent avec elle (cascade).
 */
final readonly class DeleteTeam
{
    public function __construct(private WriteAuditLog $audit) {}

    public function execute(Team $team, AuditContext $context): void
    {
        DB::transaction(function () use ($team, $context): void {
            $this->audit->execute(
                $context->organizationId,
                $context->user,
                'team.deleted',
                $team,
                $team->only(['code', 'name', 'status']),
                null,
                null,
                $context->ipAddress,
            );

            $team->delete();
        });
    }
}
