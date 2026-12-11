<?php

declare(strict_types=1);

namespace App\Modules\Drivers\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Drivers\DTOs\TeamData;
use App\Modules\Drivers\Models\Team;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;

/**
 * Crée une équipe de l'organisation active, avec ses membres, en une transaction.
 */
final readonly class CreateTeam
{
    public function __construct(
        private SyncTeamMembers $sync,
        private WriteAuditLog $audit,
    ) {}

    public function execute(TeamData $data, AuditContext $context): Team
    {
        return DB::transaction(function () use ($data, $context): Team {
            $team = Team::create([
                'organization_id' => $context->organizationId,
                'code' => $data->code,
                'name' => $data->name,
                'status' => $data->status,
            ]);

            $this->audit->execute(
                $context->organizationId,
                $context->user,
                'team.created',
                $team,
                null,
                $team->only(['organization_id', 'code', 'name', 'status']),
                null,
                $context->ipAddress,
            );

            return $this->sync->execute($team, $data->members, $context);
        });
    }
}
