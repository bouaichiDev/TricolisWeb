<?php

declare(strict_types=1);

namespace App\Modules\Receptions\Queries;

use App\Modules\Receptions\Models\Reception;
use Illuminate\Database\Eloquent\Builder;

/**
 * Filtres et compteurs des réceptions, sur un périmètre déjà borné par
 * `ReceptionScope`. La recherche accepte le numéro seul (`45879`) ou le
 * libellé préfixé (`IKEA-45879`).
 */
final class ReceptionListQuery
{
    /**
     * @param  Builder<Reception>  $scope
     * @param  array<string, mixed>  $filters
     * @return Builder<Reception>
     */
    public function apply(Builder $scope, array $filters): Builder
    {
        $search = trim((string) ($filters['search'] ?? ''));

        return self::withCounts($scope)
            ->with(['customer:id,code,name', 'depot:id,name'])
            ->when($filters['depotId'] ?? null, static fn (Builder $q, string $id) => $q->where('depot_id', $id))
            ->when($filters['customerId'] ?? null, static fn (Builder $q, string $id) => $q->where('customer_id', $id))
            ->when($filters['status'] ?? null, static fn (Builder $q, string $status) => $q->where('status', $status))
            ->when($search !== '', static fn (Builder $q) => $q->where(static function (Builder $match) use ($search): void {
                $match->where('external_number', 'like', '%'.addcslashes($search, '%_\\').'%');

                if (preg_match('/^(.+)-([^-]+)$/', $search, $parts) === 1) {
                    $match->orWhere(static fn (Builder $prefixed) => $prefixed
                        ->where('external_number', $parts[2])
                        ->whereHas('customer', static fn (Builder $customer) => $customer->where('code', $parts[1])));
                }
            }))
            ->orderByRaw("case when status in ('closed', 'partial') then 1 else 0 end")
            ->orderByDesc('created_at');
    }

    /**
     * @param  Builder<Reception>  $query
     * @return Builder<Reception>
     */
    public static function withCounts(Builder $query): Builder
    {
        return $query->withCount([
            'packages as packages_total',
            'packages as packages_expected' => static fn (Builder $q) => $q->where('presence', 'expected'),
            'packages as packages_received' => static fn (Builder $q) => $q->where('presence', 'received')->where('condition', '!=', 'refused'),
            'packages as packages_missing' => static fn (Builder $q) => $q->where('presence', 'missing'),
            'packages as packages_damaged' => static fn (Builder $q) => $q->where('condition', 'damaged'),
            'packages as packages_refused' => static fn (Builder $q) => $q->where('condition', 'refused'),
        ]);
    }
}
