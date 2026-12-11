<?php

declare(strict_types=1);

namespace App\Modules\Resources\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Resources\Data\GrantQualificationData;
use App\Modules\Resources\Enums\ResourceType;
use App\Modules\Resources\Models\Qualification;
use App\Modules\Resources\Models\ResourceQualification;
use App\Modules\Resources\Services\ResourceResolver;
use App\Modules\Resources\Support\DatedRows;
use App\Modules\Resources\Support\GrantRules;
use App\Modules\Resources\Support\ValidityPeriod;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;

/** Attribue une aptitude de l'organisation à une ressource, pour une période. */
final readonly class GrantQualification
{
    public function __construct(private WriteAuditLog $audit, private ResourceResolver $resolver) {}

    public function execute(ResourceType $type, string $resourceId, GrantQualificationData $data, AuditContext $context): ResourceQualification
    {
        $resource = $this->resolver->find($type, $resourceId, $context->organizationId);
        $qualification = Qualification::inOrganization($context->organizationId)->findOrFail($data->qualificationId);

        GrantRules::assertTarget($qualification, $type);
        GrantRules::assertLevelAndValue($qualification, $data->level, $data->value);
        $period = ValidityPeriod::fromNullable($data->validFrom, $data->validTo);

        return DB::transaction(function () use ($type, $resource, $qualification, $data, $period, $context): ResourceQualification {
            // Verrou sur la ressource : deux attributions simultanées ne se chevauchent pas.
            $resource->newQuery()->whereKey($resource->getKey())->lockForUpdate()->first();

            DatedRows::assertNoOverlap(
                ResourceQualification::query()->where('resource_type', $type->value)
                    ->where('resource_id', $resource->getKey())->where('qualification_id', $qualification->id),
                $period,
                null,
                'validFrom',
            );

            $grant = ResourceQualification::create([
                'organization_id' => $context->organizationId,
                'resource_type' => $type->value,
                'resource_id' => $resource->getKey(),
                'qualification_id' => $qualification->id,
                'level' => $data->level,
                'value' => $data->value,
                'valid_from' => $period->from?->toDateString(),
                'valid_to' => $period->to?->toDateString(),
                'created_by' => $context->user?->id,
                'created_at' => now(),
            ]);

            $this->audit->execute($context->organizationId, $context->user, 'resource_qualification.granted', $grant, null, $grant->toArray(), null, $context->ipAddress);

            return $grant;
        });
    }
}
