<?php

declare(strict_types=1);

namespace App\Modules\PackageAnomalies\Queries;

use App\Http\Requests\Api\V1\Packages\ListPackageAnomaliesRequest;
use App\Modules\Organizations\Models\Organization;
use App\Modules\PackageAnomalies\Models\PackageAnomaly;
use App\Modules\Packages\Models\Package;
use Carbon\CarbonImmutable;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Database\Eloquent\Builder;

/**
 * Les anomalies de l'organisation active, les plus récentes d'abord. La période se lit
 * en jours de l'organisation, sur la date d'ouverture.
 */
final class PackageAnomalyListQuery
{
    /** @var list<string> */
    public const array RELATIONS = [
        'package:id,order_id,barcode,reference,description,status,current_stock_location_id', 'package.order:id,order_number,customer_id', 'package.order.customer:id,code,name',
        'tour:id,tour_number,tour_date', 'depot:id,name', 'opener:id,first_name,last_name', 'resolver:id,first_name,last_name',
    ];

    public function paginate(ListPackageAnomaliesRequest $request, string $organizationId): LengthAwarePaginator
    {
        $data = $request->validated();
        $timezone = (string) (Organization::whereKey($organizationId)->value('timezone') ?? config('app.timezone'));

        return PackageAnomaly::with(self::RELATIONS)->where('organization_id', $organizationId)
            ->when($data['status'] ?? null, static fn (Builder $query, string $status) => $query->where('status', $status))
            ->when($data['type'] ?? null, static fn (Builder $query, string $type) => $query->where('anomaly_type', $type))
            ->when($data['source'] ?? null, static fn (Builder $query, string $source) => $query->where('source', $source))
            ->when($data['depotId'] ?? null, static fn (Builder $query, string $depotId) => $query->where('depot_id', $depotId))
            ->when($data['tourId'] ?? null, static fn (Builder $query, string $tourId) => $query->where('tour_id', $tourId))
            ->when($data['from'] ?? null, static fn (Builder $query, string $from) => $query->where('opened_at', '>=', CarbonImmutable::parse($from, $timezone)->startOfDay()->utc()))
            ->when($data['to'] ?? null, static fn (Builder $query, string $to) => $query->where('opened_at', '<', CarbonImmutable::parse($to, $timezone)->addDay()->startOfDay()->utc()))
            ->when(trim((string) ($data['search'] ?? '')) !== '', fn (Builder $query) => $query->whereHas('package', fn (Builder $package) => self::search($package, trim((string) $data['search']))))
            ->orderByDesc('opened_at')->orderByDesc('id')
            ->paginate($request->getPerPage());
    }

    /**
     * Le même critère pour la liste et pour le colis à signaler.
     *
     * @param  Builder<Package>  $packages
     * @return Builder<Package>
     */
    public static function search(Builder $packages, string $term): Builder
    {
        $like = '%'.addcslashes($term, '%_\\').'%';

        return $packages->where(static fn (Builder $found) => $found->where('barcode', 'like', $like)->orWhere('reference', 'like', $like)
            ->orWhereHas('order', static fn (Builder $order) => $order->where('order_number', 'like', $like)));
    }
}
