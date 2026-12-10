<?php

declare(strict_types=1);

namespace App\Modules\Resources\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Resources\Enums\ResourceType;
use App\Modules\Resources\Models\ResourceQualification;
use App\Modules\Resources\Services\ResourceResolver;
use App\Modules\Resources\Support\DatedRows;
use App\Modules\Resources\Support\GrantRules;
use App\Modules\Resources\Support\ValidityPeriod;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;

/** Modifie niveau, valeur ou période d'une attribution ; l'aptitude et la ressource sont figées. */
final readonly class UpdateGrantedQualification
{
    public function __construct(private WriteAuditLog $audit, private ResourceResolver $resolver) {}

    /** @param  array{level?: int|null, value?: int|float|string|null, validFrom?: string|null, validTo?: string|null}  $data */
    public function execute(ResourceQualification $grant, array $data, AuditContext $context): ResourceQualification
    {
        $qualification = $grant->qualification;
        $level = array_key_exists('level', $data) ? $data['level'] : $grant->level;
        $value = array_key_exists('value', $data) ? $data['value'] : $grant->value;
        GrantRules::assertLevelAndValue($qualification, $level, $value);

        $period = ValidityPeriod::fromNullable(
            array_key_exists('validFrom', $data) ? $data['validFrom'] : $grant->valid_from?->toDateString(),
            array_key_exists('validTo', $data) ? $data['validTo'] : $grant->valid_to?->toDateString(),
        );

        return DB::transaction(function () use ($grant, $level, $value, $period, $context): ResourceQualification {
            // Même verrou que l'attribution : la ressource sérialise les écritures de ses périodes.
            $resource = $this->resolver->find(ResourceType::from($grant->resource_type), $grant->resource_id, $context->organizationId);
            $resource->newQuery()->whereKey($resource->getKey())->lockForUpdate()->first();

            DatedRows::assertNoOverlap(
                ResourceQualification::query()->where('resource_type', $grant->resource_type)
                    ->where('resource_id', $grant->resource_id)->where('qualification_id', $grant->qualification_id),
                $period,
                $grant->id,
                'validFrom',
            );

            $old = $grant->toArray();
            $grant->update([
                'level' => $level,
                'value' => $value,
                'valid_from' => $period->from?->toDateString(),
                'valid_to' => $period->to?->toDateString(),
            ]);

            $this->audit->execute($context->organizationId, $context->user, 'resource_qualification.updated', $grant, $old, $grant->toArray(), null, $context->ipAddress);

            return $grant;
        });
    }
}
