<?php

declare(strict_types=1);

namespace App\Modules\Collections\Queries;

use App\Modules\Collections\Models\OrderServiceCollection;
use App\Shared\Support\Money;
use Illuminate\Database\Query\Builder as QueryBuilder;
use Illuminate\Support\Facades\DB;

/**
 * Les totaux de la liste filtrée, calculés en base : par devise, jamais additionnées entre elles. Le reste d'un
 * encaissement est borné à zéro avant la somme, comme `CollectionTotals` ; le refusé ne compte nulle part.
 */
final readonly class CollectionSummary
{
    /**
     * @param  array<string, mixed>  $filters
     * @return array<string, mixed>
     */
    public function of(array $filters, string $organizationId): array
    {
        $codes = (array) config('collections.declaration_statuses');
        $filtered = static fn (array $more = []) => CollectionFilters::apply(OrderServiceCollection::inOrganization($organizationId), [...$filters, ...$more], $organizationId);
        $sum = static fn (string $status) => static fn (QueryBuilder $sub) => $sub->from('collection_declarations as d')->selectRaw('COALESCE(SUM(d.amount), 0)')
            ->whereColumn('d.order_service_collection_id', 'order_service_collections.id')->where('d.status', $status);

        $rows = $filtered()->toBase()->select(['order_service_collections.currency_code', 'order_service_collections.expected_amount'])
            ->selectSub($sum((string) $codes['declared']), 'declared')->selectSub($sum((string) $codes['validated']), 'validated');
        $totals = DB::query()->fromSub($rows, 'c')->groupBy('currency_code')->orderBy('currency_code')
            ->selectRaw('currency_code, COUNT(*) AS n, SUM(expected_amount) AS expected, SUM(declared) AS declared, SUM(validated) AS validated')
            ->selectRaw('SUM(GREATEST(expected_amount - validated - declared, 0)) AS remaining')->get();

        return [
            'count' => (int) $totals->sum('n'),
            'pendingReview' => $filtered(['pendingReview' => true])->count(),
            'gaps' => $filtered(['gap' => true])->count(),
            'possibleDuplicates' => $filtered(['possibleDuplicate' => true])->count(),
            'totals' => $totals->map(static fn (object $row): array => [
                'currencyCode' => $row->currency_code, 'count' => (int) $row->n, 'expected' => Money::round((string) $row->expected),
                'declared' => Money::round((string) $row->declared), 'validated' => Money::round((string) $row->validated), 'remaining' => Money::round((string) $row->remaining),
            ])->values()->all(),
        ];
    }
}
