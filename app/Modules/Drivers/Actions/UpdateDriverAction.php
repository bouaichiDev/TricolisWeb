<?php

declare(strict_types=1);

namespace App\Modules\Drivers\Actions;

use App\Modules\Agencies\Services\DepotScopeGuard;
use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Drivers\DTOs\UpdateDriverData;
use App\Modules\Drivers\Enums\DriverKind;
use App\Modules\Drivers\Enums\TeamRole;
use App\Modules\Drivers\Models\Driver;
use App\Modules\Drivers\Services\PersonCommitments;
use App\Modules\Providers\Services\ProviderScopeGuard;
use App\Modules\Resources\Services\CharacteristicVersions;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Modifie un chauffeur.
 *
 * Changer de fournisseur reste possible, mais uniquement vers un fournisseur de
 * la même organisation : un chauffeur ne peut pas être déplacé hors périmètre.
 *
 * Un chauffeur ne devient pas aide-chauffeur (422 `kind`) tant qu'il est chauffeur principal d'une tournée ni
 * terminée ni annulée, ou responsable d'une équipe : jugé sous le verrou de la personne, que l'affectation d'un
 * chauffeur principal prend aussi.
 */
final readonly class UpdateDriverAction
{
    public function __construct(
        private ProviderScopeGuard $guard,
        private WriteAuditLog $audit,
        private DepotScopeGuard $depots,
        private CharacteristicVersions $versions,
        private PersonCommitments $commitments,
    ) {}

    public function execute(Driver $driver, UpdateDriverData $data, AuditContext $context): Driver
    {
        $attributes = $data->attributes->all();

        if ($attributes === []) {
            return $driver;
        }

        if ($data->attributes->has('provider_id')) {
            $this->guard->provider($data->attributes->get('provider_id'), $context->organizationId);
        }

        $this->depots->homeDepots(
            $data->attributes->get('start_depot_id'),
            $data->attributes->get('end_depot_id'),
            $context->organizationId,
        );

        return DB::transaction(function () use ($driver, $attributes, $context): Driver {
            $this->versions->lock($driver);
            $this->assertCanChangeKind($driver, $attributes['kind'] ?? null);
            $before = $driver->only(array_keys($attributes));
            $driver->update($attributes);
            $this->versions->record($driver, $context->user);
            $after = $driver->fresh()->only(array_keys($attributes));

            if ($before !== $after) {
                $this->audit->execute(
                    $context->organizationId,
                    $context->user,
                    'driver.updated',
                    $driver,
                    $before,
                    $after,
                    null,
                    $context->ipAddress,
                );
            }

            return $driver->fresh();
        });
    }

    private function assertCanChangeKind(Driver $driver, mixed $kind): void
    {
        $kind = $kind instanceof DriverKind ? $kind : DriverKind::tryFrom((string) $kind);

        if ($kind !== DriverKind::Helper || $driver->kind === DriverKind::Helper) {
            return;
        }

        if (($tourNumber = $this->commitments->openTourDriven($driver)) !== null) {
            throw ValidationException::withMessages(['kind' => [
                "Cette personne est chauffeur principal de la tournée {$tourNumber} : elle ne peut pas devenir aide-chauffeur.",
            ]]);
        }

        if (($teamCode = $this->commitments->team($driver, TeamRole::Lead)) !== null) {
            throw ValidationException::withMessages(['kind' => [
                "Cette personne est responsable de l’équipe {$teamCode} : elle ne peut pas devenir aide-chauffeur.",
            ]]);
        }
    }
}
