<?php

declare(strict_types=1);

namespace App\Modules\Resources\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Resources\Exceptions\MeasurementUnitInUse;
use App\Modules\Resources\Models\MeasurementUnit;
use App\Modules\Resources\Models\Qualification;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Supprime une unité : refusé en 422 pour une unité système, en 409
 * (`MeasurementUnitInUse`) tant qu’une capacité ou une aptitude l’utilise.
 */
final readonly class DeleteMeasurementUnit
{
    public function __construct(private WriteAuditLog $audit) {}

    public function execute(MeasurementUnit $unit, AuditContext $context): void
    {
        if ($unit->is_system) {
            throw ValidationException::withMessages([
                'unit' => ['Une unité système ne peut pas être supprimée.'],
            ]);
        }

        DB::transaction(function () use ($unit, $context): void {
            // Verrou : une capacité posée en parallèle ne doit pas passer entre le contrôle et la suppression.
            $locked = MeasurementUnit::whereKey($unit->id)->lockForUpdate()->firstOrFail();

            if ($locked->capacities()->exists()) {
                throw MeasurementUnitInUse::byCapacities();
            }
            if (Qualification::where('value_unit_id', $locked->id)->exists()) {
                throw MeasurementUnitInUse::byQualifications();
            }

            $this->audit->execute($context->organizationId, $context->user, 'measurement_unit.deleted', $unit, $unit->toArray(), null, null, $context->ipAddress);

            $unit->delete();
        });
    }
}
