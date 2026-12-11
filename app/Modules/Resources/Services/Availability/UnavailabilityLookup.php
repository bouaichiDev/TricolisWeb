<?php

declare(strict_types=1);

namespace App\Modules\Resources\Services\Availability;

use App\Modules\Resources\Enums\ResourceType;
use App\Modules\Resources\Models\ResourceUnavailability;
use App\Modules\Types\Models\TypeItem;
use Carbon\CarbonImmutable;

/** Indisponibilités non annulées qui recoupent l'intervalle, pour plusieurs ressources en une requête. */
final class UnavailabilityLookup
{
    /**
     * @param  list<string>  $ids
     * @return array<string, list<array{label: string, from: CarbonImmutable, to: CarbonImmutable, start: CarbonImmutable, end: CarbonImmutable}>> par ressource, bornes recoupées (`from`/`to`) et brutes (`start`/`end`)
     */
    public function load(ResourceType $type, array $ids, CarbonImmutable $from, CarbonImmutable $to): array
    {
        $rows = ResourceUnavailability::query()->select('resource_unavailabilities.*')
            ->addSelect(['reason_name' => TypeItem::query()->select('name')->whereColumn('type_items.id', 'resource_unavailabilities.reason_id')->limit(1)])
            ->where('resource_type', $type->value)->whereIn('resource_id', $ids)
            ->whereNull('cancelled_at')
            ->where('starts_at', '<', $to->utc()->toDateTimeString())
            ->where('ends_at', '>', $from->utc()->toDateTimeString())
            ->orderBy('starts_at')->get();

        $found = [];
        foreach ($rows as $row) {
            $start = CarbonImmutable::instance($row->starts_at);
            $end = CarbonImmutable::instance($row->ends_at);
            $found[$row->resource_id][] = [
                'label' => (string) $row->getAttribute('reason_name'),
                'from' => $start > $from ? $start : $from,
                'to' => $end < $to ? $end : $to,
                'start' => $start, 'end' => $end,
            ];
        }

        return $found;
    }
}
