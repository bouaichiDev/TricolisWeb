<?php

declare(strict_types=1);

namespace App\Modules\Drivers\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Drivers\Models\Team;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;

/**
 * Modifie une équipe ; si `$members` est fourni, il remplace tous les membres.
 */
final readonly class UpdateTeam
{
    public function __construct(
        private SyncTeamMembers $sync,
        private WriteAuditLog $audit,
    ) {}

    /**
     * @param  array<string, mixed>  $attributes  colonnes à modifier (code, name, status)
     * @param  list<array{driverId: string, role: string}>|null  $members
     */
    public function execute(Team $team, array $attributes, ?array $members, AuditContext $context): Team
    {
        return DB::transaction(function () use ($team, $attributes, $members, $context): Team {
            $before = $team->only(array_keys($attributes));
            $team->update($attributes);
            $after = $team->fresh()->only(array_keys($attributes));

            if ($attributes !== [] && $before !== $after) {
                $this->audit->execute(
                    $context->organizationId,
                    $context->user,
                    'team.updated',
                    $team,
                    $before,
                    $after,
                    null,
                    $context->ipAddress,
                );
            }

            return $members === null ? $team->fresh() : $this->sync->execute($team, $members, $context);
        });
    }
}
