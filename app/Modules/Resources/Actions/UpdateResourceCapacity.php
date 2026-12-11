<?php

declare(strict_types=1);

namespace App\Modules\Resources\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Resources\Models\ResourceCapacity;
use App\Modules\Resources\Support\DatedRows;
use App\Modules\Resources\Support\ValidityPeriod;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;

/** Modifie la valeur, le niveau ou la période d’une capacité ; l’unité et la ressource sont figées. */
final readonly class UpdateResourceCapacity
{
    public function __construct(private WriteAuditLog $audit) {}

    /** @param  array{value?: int|float|string, level?: int|null, validFrom?: string|null, validTo?: string|null}  $data */
    public function execute(ResourceCapacity $capacity, array $data, AuditContext $context): ResourceCapacity
    {
        $period = ValidityPeriod::fromNullable(
            array_key_exists('validFrom', $data) ? $data['validFrom'] : $capacity->valid_from?->toDateString(),
            array_key_exists('validTo', $data) ? $data['validTo'] : $capacity->valid_to?->toDateString(),
        );

        return DB::transaction(function () use ($capacity, $data, $period, $context): ResourceCapacity {
            DatedRows::assertNoOverlap(
                ResourceCapacity::query()->where('resource_type', $capacity->resource_type)
                    ->where('resource_id', $capacity->resource_id)->where('unit_id', $capacity->unit_id),
                $period,
                $capacity->id,
                'validFrom',
            );

            $old = $capacity->toArray();
            $capacity->update([
                'value' => $data['value'] ?? $capacity->value,
                'level' => array_key_exists('level', $data) ? $data['level'] : $capacity->level,
                'valid_from' => $period->from?->toDateString(),
                'valid_to' => $period->to?->toDateString(),
            ]);

            $this->audit->execute($context->organizationId, $context->user, 'resource_capacity.updated', $capacity, $old, $capacity->toArray(), null, $context->ipAddress);

            return $capacity;
        });
    }
}
