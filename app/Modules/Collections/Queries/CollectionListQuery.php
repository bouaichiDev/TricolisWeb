<?php

declare(strict_types=1);

namespace App\Modules\Collections\Queries;

use App\Http\Requests\Api\V1\Collections\ListCollectionRequest;
use App\Modules\Collections\Models\CollectionDeclaration;
use App\Modules\Collections\Models\OrderServiceCollection;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Database\Eloquent\Builder;

/**
 * Encaissements et déclarations de l'organisation active, sans autre périmètre que le sien. Tout ce qu'une ligne affiche
 * est chargé d'avance : les montants se calculent sans requête par ligne. Sans tri choisi, les plus récents d'abord.
 */
final readonly class CollectionListQuery
{
    /** @var list<string> */
    public const array RELATIONS = ['declarations', 'orderService:id,order_id,service_number', 'orderService.order:id,order_number'];

    public function collections(ListCollectionRequest $request, string $organizationId): LengthAwarePaginator
    {
        $query = OrderServiceCollection::inOrganization($organizationId)->with(self::RELATIONS)
            ->when($request->filled('orderServiceId'), static fn (Builder $where) => $where->where('order_service_id', $request->validated('orderServiceId')))
            ->when($request->filled('status'), static fn (Builder $where) => $where->where('status', $request->validated('status')));

        if ($request->filled('search')) {
            $like = '%'.addcslashes((string) $request->validated('search'), '%_\\').'%';
            $query->where(static fn (Builder $where) => $where->where('reference', 'like', $like)->orWhere('beneficiary', 'like', $like));
        }

        return $this->sorted($query, $request, ['created_at', 'updated_at', 'expected_amount', 'status'], 'created_at');
    }

    public function declarations(ListCollectionRequest $request, string $organizationId): LengthAwarePaginator
    {
        $query = CollectionDeclaration::inOrganization($organizationId)
            ->when($request->filled('collectionId'), static fn (Builder $where) => $where->where('order_service_collection_id', $request->validated('collectionId')))
            ->when($request->filled('driverId'), static fn (Builder $where) => $where->where('driver_id', $request->validated('driverId')))
            ->when($request->filled('status'), static fn (Builder $where) => $where->where('status', $request->validated('status')))
            ->when($request->filled('orderServiceId'), static fn (Builder $where) => $where->whereHas('collection', static fn (Builder $collection) => $collection->where('order_service_id', $request->validated('orderServiceId'))));

        return $this->sorted($query, $request, ['declared_at', 'amount', 'status', 'validated_at'], 'declared_at');
    }

    /**
     * @template TModel of \Illuminate\Database\Eloquent\Model
     *
     * @param  Builder<TModel>  $query
     * @param  list<string>  $sortable
     */
    private function sorted(Builder $query, ListCollectionRequest $request, array $sortable, string $default): LengthAwarePaginator
    {
        $sort = $request->getSort($default, $sortable);

        return $query->orderBy($sort, $request->validated('direction') ?? 'desc')->orderByDesc('id')->paginate($request->getPerPage());
    }
}
