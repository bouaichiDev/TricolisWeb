<?php

declare(strict_types=1);

namespace App\Modules\Drivers\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Drivers\Exceptions\DriverStillInTeam;
use App\Modules\Drivers\Models\Driver;
use App\Modules\Drivers\Models\DriverActivity;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Supprime un chauffeur.
 *
 * Le cahier des charges demande de refuser la suppression d'un chauffeur
 * référencé par une tournée. Le module Tours n'existe pas encore : le contrôle
 * sera ajouté avec la phase Planification, et il devra l'être avant que les
 * tournées ne soient exploitées.
 *
 * Une personne membre d'une équipe ne se supprime pas non plus (`DriverStillInTeam`, 409).
 *
 * Un chauffeur qui a déclaré des temps (pauses, service, attentes) ne se
 * supprime pas : ce sont des relevés de temps de travail à conserver.
 */
final readonly class DeleteDriverAction
{
    public function __construct(private WriteAuditLog $audit) {}

    public function execute(Driver $driver, AuditContext $context): void
    {
        $teamCode = DB::table('team_members')->join('teams', 'teams.id', '=', 'team_members.team_id')
            ->where('team_members.driver_id', $driver->id)->orderBy('teams.code')->value('teams.code');

        if ($teamCode !== null) {
            throw DriverStillInTeam::inTeam($teamCode);
        }

        DB::transaction(function () use ($driver, $context): void {
            if (DriverActivity::where('driver_id', $driver->id)->exists()) {
                throw ValidationException::withMessages(['driver' => ['Ce chauffeur a des temps de travail enregistrés : désactivez-le plutôt que de le supprimer.']]);
            }

            $this->audit->execute(
                $context->organizationId,
                $context->user,
                'driver.deleted',
                $driver,
                $driver->only(['provider_id', 'code', 'name', 'status']),
                null,
                null,
                $context->ipAddress,
            );

            $driver->delete();
        });
    }
}
