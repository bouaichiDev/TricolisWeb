<?php

declare(strict_types=1);

namespace App\Modules\Drivers\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Drivers\Exceptions\DriverStillInTeam;
use App\Modules\Drivers\Exceptions\DriverStillInTourCrew;
use App\Modules\Drivers\Models\Driver;
use App\Modules\Drivers\Models\DriverActivity;
use App\Modules\Drivers\Services\PersonCommitments;
use App\Modules\Tours\Services\TourResourceLocks;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Supprime un chauffeur.
 *
 * Une personne membre d'une équipe (`DriverStillInTeam`, 409) ou de l'équipage d'une tournée
 * (`DriverStillInTourCrew`, 409) ne se supprime pas. Ces contrôles ont lieu sous le verrou de la personne, première
 * lecture de la transaction : un ajout concurrent à un équipage (qui verrouille la personne d'abord) est vu.
 * Le cahier des charges demande aussi de refuser la suppression du chauffeur principal d'une tournée : ce contrôle
 * reste à ajouter avec la Planification ; d'ici là la base le détache (`tours.driver_id` en SET NULL).
 *
 * Un chauffeur qui a déclaré des temps (pauses, service, attentes) ne se
 * supprime pas : ce sont des relevés de temps de travail à conserver.
 */
final readonly class DeleteDriverAction
{
    public function __construct(private WriteAuditLog $audit, private PersonCommitments $commitments) {}

    public function execute(Driver $driver, AuditContext $context): void
    {
        DB::transaction(function () use ($driver, $context): void {
            Driver::whereKey($driver->id)->lockForUpdate()->first(['id']);

            if (($teamCode = $this->commitments->team($driver)) !== null) {
                throw DriverStillInTeam::inTeam($teamCode);
            }

            if (($tourNumber = $this->commitments->crewTour($driver)) !== null) {
                throw DriverStillInTourCrew::inTour($tourNumber);
            }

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
        }, TourResourceLocks::DEADLOCK_ATTEMPTS);
    }
}
