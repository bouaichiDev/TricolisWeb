<?php

declare(strict_types=1);

namespace App\Modules\Resources\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Resources\Models\MeasurementUnit;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;

/** Crée une unité propre à l’organisation (jamais une unité système). */
final readonly class CreateMeasurementUnit
{
    public function __construct(private WriteAuditLog $audit) {}

    /** @param  array{code: string, name: string, symbol: string, dimension: string, status?: string}  $data */
    public function execute(array $data, AuditContext $context): MeasurementUnit
    {
        return DB::transaction(function () use ($data, $context): MeasurementUnit {
            $unit = MeasurementUnit::create([
                'organization_id' => $context->organizationId,
                'code' => $data['code'],
                'name' => $data['name'],
                'symbol' => $data['symbol'],
                'dimension' => $data['dimension'],
                'is_system' => false,
                'status' => $data['status'] ?? 'active',
            ]);

            $this->audit->execute($context->organizationId, $context->user, 'measurement_unit.created', $unit, null, $unit->toArray(), null, $context->ipAddress);

            return $unit;
        });
    }
}
