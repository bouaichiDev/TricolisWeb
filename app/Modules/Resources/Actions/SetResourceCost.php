<?php

declare(strict_types=1);

namespace App\Modules\Resources\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Resources\Enums\ResourceType;
use App\Modules\Resources\Models\ResourceCost;
use App\Modules\Resources\Support\CostCurrency;
use App\Modules\Resources\Support\DatedRows;
use App\Modules\Resources\Support\ValidityPeriod;
use App\Shared\Support\AuditContext;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\DB;

/** Pose un coût daté sur une ressource. */
final readonly class SetResourceCost
{
    public function __construct(private WriteAuditLog $audit) {}

    /** @param  array{costType: string, amount: int|float|string, currencyCode?: string|null, validFrom?: string|null, validTo?: string|null}  $data */
    public function execute(ResourceType $type, Model $resource, array $data, AuditContext $context): ResourceCost
    {
        $currency = CostCurrency::resolve($context->organizationId, $data['currencyCode'] ?? null);
        $period = ValidityPeriod::fromNullable($data['validFrom'] ?? null, $data['validTo'] ?? null);

        return DB::transaction(function () use ($type, $resource, $data, $currency, $period, $context): ResourceCost {
            // Premier ordre de la transaction : deux poses simultanées se
            // sérialisent sur la ressource avant le contrôle de chevauchement.
            $resource->newQuery()->whereKey($resource->getKey())->lockForUpdate()->first();

            DatedRows::assertNoOverlap(
                ResourceCost::query()->where('resource_type', $type->value)
                    ->where('resource_id', $resource->getKey())->where('cost_type', $data['costType']),
                $period,
                null,
                'validFrom',
            );

            $cost = ResourceCost::create([
                'organization_id' => $context->organizationId,
                'resource_type' => $type->value,
                'resource_id' => $resource->getKey(),
                'cost_type' => $data['costType'],
                'amount' => $data['amount'],
                'currency_code' => $currency,
                'valid_from' => $period->from?->toDateString(),
                'valid_to' => $period->to?->toDateString(),
                'created_by' => $context->user?->id,
                'created_at' => now(),
            ]);

            $this->audit->execute($context->organizationId, $context->user, 'resource.cost_set', $cost, null, $cost->toArray(), null, $context->ipAddress);

            return $cost;
        });
    }
}
