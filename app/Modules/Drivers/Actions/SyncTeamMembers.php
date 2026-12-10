<?php

declare(strict_types=1);

namespace App\Modules\Drivers\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Drivers\Enums\DriverKind;
use App\Modules\Drivers\Enums\TeamRole;
use App\Modules\Drivers\Models\Driver;
use App\Modules\Drivers\Models\Team;
use App\Modules\Drivers\Models\TeamMember;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Remplace l'ensemble des membres d'une équipe.
 *
 * Au plus un responsable, et c'est un chauffeur ; chaque personne appartient à
 * l'organisation de l'équipe et n'apparaît qu'une fois. Zéro responsable est
 * permis. Erreurs en 422 sur `members`.
 */
final readonly class SyncTeamMembers
{
    public function __construct(private WriteAuditLog $audit) {}

    /**
     * @param  list<array{driverId: string, role: string}>  $members
     */
    public function execute(Team $team, array $members, AuditContext $context): Team
    {
        $this->assertValid($team, $members);

        return DB::transaction(function () use ($team, $members, $context): Team {
            $before = $this->snapshot($team);

            $team->members()->delete();
            foreach ($members as $member) {
                TeamMember::create(['team_id' => $team->id, 'driver_id' => $member['driverId'], 'role' => $member['role']]);
            }

            $this->audit->execute(
                $context->organizationId,
                $context->user,
                'team.members_synced',
                $team,
                ['members' => $before],
                ['members' => $this->snapshot($team)],
                null,
                $context->ipAddress,
            );

            return $team->load('members.driver');
        });
    }

    /**
     * @return list<array{driverId: string, role: string}>
     */
    private function snapshot(Team $team): array
    {
        return $team->members()->orderBy('driver_id')->get()
            ->map(fn (TeamMember $m): array => ['driverId' => $m->driver_id, 'role' => $m->role->value])
            ->all();
    }

    /**
     * @param  list<array{driverId: string, role: string}>  $members
     */
    private function assertValid(Team $team, array $members): void
    {
        $ids = array_column($members, 'driverId');

        if (count($ids) !== count(array_unique($ids))) {
            $this->fail('Une personne ne peut figurer qu\'une fois dans l\'équipe.');
        }

        $drivers = Driver::where('organization_id', $team->organization_id)->whereIn('id', $ids)->get()->keyBy('id');

        if ($drivers->count() !== count($ids)) {
            $this->fail('Une personne n\'appartient pas à l\'organisation active.');
        }

        $leads = array_filter($members, fn (array $m): bool => $m['role'] === TeamRole::Lead->value);

        if (count($leads) > 1) {
            $this->fail('Une équipe ne peut avoir qu\'un seul responsable.');
        }

        foreach ($leads as $lead) {
            if ($drivers[$lead['driverId']]->kind !== DriverKind::Driver) {
                $this->fail('Le responsable d\'équipe doit être un chauffeur.');
            }
        }
    }

    private function fail(string $message): never
    {
        throw ValidationException::withMessages(['members' => [$message]]);
    }
}
