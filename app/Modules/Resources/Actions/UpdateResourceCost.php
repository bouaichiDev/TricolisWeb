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
use Illuminate\Support\Facades\DB;

/** Modifie le montant, la devise ou la période d’un coût ; le type de coût et la ressource sont figés. */
final readonly class UpdateResourceCost
{
    public function __construct(private WriteAuditLog $audit) {}

    /** @param  array{amount?: int|float|string, currencyCode?: string|null, validFrom?: string|null, validTo?: string|null}  $data */
    public function execute(ResourceCost $cost, array $data, AuditContext $context): ResourceCost
    {
        $currency = CostCurrency::resolve($context->organizationId, $data['currencyCode'] ?? null);
        $type = ResourceType::from($cost->resource_type);

        return DB::transaction(function () use ($cost, $type, $data, $currency, $context): ResourceCost {
            // Premier ordre de la transaction : le verrou de la ressource, puis la relecture du coût.
            $type->modelClass()::query()->whereKey($cost->resource_id)->lockForUpdate()->first();
            $cost->refresh();

            $period = ValidityPeriod::fromNullable(
                array_key_exists('validFrom', $data) ? $data['validFrom'] : $cost->valid_from?->toDateString(),
                array_key_exists('validTo', $data) ? $data['validTo'] : $cost->valid_to?->toDateString(),
            );

            DatedRows::assertNoOverlap(
                ResourceCost::query()->where('resource_type', $cost->resource_type)
                    ->where('resource_id', $cost->resource_id)->where('cost_type', $cost->cost_type),
                $period,
                $cost->id,
                'validFrom',
            );

            $old = $cost->toArray();
            $cost->update([
                'amount' => $data['amount'] ?? $cost->amount,
                'currency_code' => $currency,
                'valid_from' => $period->from?->toDateString(),
                'valid_to' => $period->to?->toDateString(),
            ]);

            $this->audit->execute($context->organizationId, $context->user, 'resource.cost_updated', $cost, $old, $cost->toArray(), null, $context->ipAddress);

            return $cost;
        });
    }
}
