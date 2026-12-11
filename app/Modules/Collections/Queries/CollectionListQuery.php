<?php

declare(strict_types=1);

namespace App\Modules\Collections\Queries;

use App\Http\Requests\Api\V1\Collections\ListCollectionRequest;
use App\Modules\Collections\Models\CollectionDeclaration;
use App\Modules\Collections\Models\OrderServiceCollection;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * Encaissements et déclarations de l'organisation active, sans autre périmètre que le sien. Tout ce qu'une ligne affiche
 * est chargé d'avance : les montants et signaux se calculent sans requête par ligne. Sans tri choisi, les plus récents d'abord.
 */
final readonly class CollectionListQuery
{
    /**
     * Ce qu'affiche une ligne : service, commande, client, la tournée de l'affectation courante, et des déclarations leurs
     * auteurs et justificatifs.
     *
     * @return array<int|string, mixed>
     */
    public static function relations(): array
    {
        return [
            'declarations.driver:id,name', 'declarations.declarer:id,first_name,last_name', 'declarations.validator:id,first_name,last_name',
            'declarations.rejecter:id,first_name,last_name', 'declarations.documents',
            'orderService:id,order_id,service_number,status', 'orderService.order:id,order_number,customer_id,currency_code', 'orderService.order.customer:id,name',
            'orderService.tourStopServices' => static fn (HasMany $planned) => $planned->where('is_active_assignment', true),
            'orderService.tourStopServices.tourStop:id,tour_id', 'orderService.tourStopServices.tourStop.tour:id,tour_number,tour_date,driver_id,provider_id',
            'orderService.tourStopServices.tourStop.tour.driver:id,name', 'orderService.tourStopServices.tourStop.tour.provider:id,name',
        ];
    }

    public function collections(ListCollectionRequest $request, string $organizationId): LengthAwarePaginator
    {
        $query = CollectionFilters::apply(OrderServiceCollection::inOrganization($organizationId)->with(self::relations()), $request->validated(), $organizationId);

        return $this->sorted($query, $request, ['created_at', 'updated_at', 'expected_amount', 'status'], 'created_at');
    }

    public function declarations(ListCollectionRequest $request, string $organizationId): LengthAwarePaginator
    {
        $query = CollectionDeclaration::inOrganization($organizationId)->with(['driver:id,name', 'declarer:id,first_name,last_name', 'validator:id,first_name,last_name', 'rejecter:id,first_name,last_name', 'documents', 'collection.declarations'])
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
        $model = $query->getModel();

        return $query->orderBy($model->qualifyColumn($sort), $request->validated('direction') ?? 'desc')->orderByDesc($model->qualifyColumn('id'))->paginate($request->getPerPage());
    }
}
