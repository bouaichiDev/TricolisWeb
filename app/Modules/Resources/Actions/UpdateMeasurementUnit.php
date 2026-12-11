<?php

declare(strict_types=1);

namespace App\Modules\Resources\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Resources\Models\MeasurementUnit;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/** Renomme une unité. Une unité système est figée : le schéma s’y réfère par son code. */
final readonly class UpdateMeasurementUnit
{
    public function __construct(private WriteAuditLog $audit) {}

    /** @param  array{name?: string, symbol?: string, status?: string}  $data */
    public function execute(MeasurementUnit $unit, array $data, AuditContext $context): MeasurementUnit
    {
        if ($unit->is_system) {
            throw ValidationException::withMessages([
                'unit' => ['Une unité système ne peut pas être modifiée.'],
            ]);
        }

        return DB::transaction(function () use ($unit, $data, $context): MeasurementUnit {
            $old = $unit->toArray();
            $unit->update($data);

            $this->audit->execute($context->organizationId, $context->user, 'measurement_unit.updated', $unit, $old, $unit->toArray(), null, $context->ipAddress);

            return $unit;
        });
    }
}
