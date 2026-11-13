<?php

declare(strict_types=1);

namespace App\Modules\Collections\Queries;

use App\Modules\Collections\Models\OrderServiceCollection;
use App\Modules\Collections\Services\PossibleDuplicates;
use App\Modules\Organizations\Support\OrganizationClock;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Query\Builder as QueryBuilder;

/**
 * Les filtres de la liste des encaissements, partagés avec ses totaux : client, commande, service, chauffeur (déclarant ou
 * chauffeur de la tournée), fournisseur (celui de la tournée où le service est affecté), période (création ou déclaration,
 * jours de l'organisation), statut, et les signaux « en attente », « écart », « doublon possible ».
 */
final readonly class CollectionFilters
{
    /**
     * @param  array<string, mixed>  $filters  validés par `ListCollectionRequest`
     * @return Builder<OrderServiceCollection>
     */
    public static function apply(Builder $query, array $filters, string $organizationId): Builder
    {
        $has = static fn (string $key): bool => isset($filters[$key]) && $filters[$key] !== '' && $filters[$key] !== false;
        $codes = (array) config('collections.declaration_statuses');

        $query->when($has('orderServiceId'), static fn (Builder $where) => $where->where('order_service_id', $filters['orderServiceId']))
            ->when($has('status'), static fn (Builder $where) => $where->where('order_service_collections.status', $filters['status']))
            ->when($has('orderId'), static fn (Builder $where) => $where->whereHas('orderService', static fn (Builder $service) => $service->where('order_id', $filters['orderId'])))
            ->when($has('customerId'), static fn (Builder $where) => $where->whereHas('orderService.order', static fn (Builder $order) => $order->where('customer_id', $filters['customerId'])))
            ->when($has('providerId'), static fn (Builder $where) => $where->whereExists(self::onTour('tours.provider_id', (string) $filters['providerId'])))
            ->when($has('driverId'), static fn (Builder $where) => $where->where(static fn (Builder $either) => $either
                ->whereHas('declarations', static fn (Builder $declaration) => $declaration->where('driver_id', $filters['driverId']))
                ->orWhereExists(self::onTour('tours.driver_id', (string) $filters['driverId']))))
            ->when($has('pendingReview'), static fn (Builder $where) => $where->whereHas('declarations', static fn (Builder $declaration) => $declaration->where('status', $codes['declared'])))
            ->when($has('gap'), static fn (Builder $where) => self::gaps($where, (string) $codes['validated']))
            ->when($has('possibleDuplicate'), static fn (Builder $where) => $where->whereHas('declarations', static fn (Builder $declaration) => PossibleDuplicates::whereFlagged($declaration)));

        if ($has('from') || $has('to')) {
            $from = $has('from') ? OrganizationClock::dayStart((string) $filters['from'], $organizationId) : null;
            $to = $has('to') ? OrganizationClock::dayEnd((string) $filters['to'], $organizationId) : null;
            $period = static fn (Builder $where, string $column) => $where->when($from, static fn (Builder $q) => $q->where($column, '>=', $from))
                ->when($to, static fn (Builder $q) => $q->where($column, '<', $to));

            ($filters['periodField'] ?? 'created_at') === 'declared_at'
                ? $query->whereHas('declarations', static fn (Builder $declaration) => $period($declaration, 'collection_declarations.declared_at'))
                : $period($query, 'order_service_collections.created_at');
        }
        if ($has('search')) {
            $like = '%'.addcslashes((string) $filters['search'], '%_\\').'%';
            $query->where(static fn (Builder $where) => $where->where('order_service_collections.reference', 'like', $like)->orWhere('beneficiary', 'like', $like)
                ->orWhereHas('orderService.order', static fn (Builder $order) => $order->where('order_number', 'like', $like)));
        }

        return $query;
    }

    /** Le service est affecté (affectation active) à une tournée dont `$column` vaut `$id`. */
    private static function onTour(string $column, string $id): \Closure
    {
        return static fn (QueryBuilder $planned) => $planned->from('tour_stop_services')
            ->join('tour_stops', 'tour_stops.id', '=', 'tour_stop_services.tour_stop_id')->join('tours', 'tours.id', '=', 'tour_stops.tour_id')
            ->whereColumn('tour_stop_services.order_service_id', 'order_service_collections.order_service_id')
            ->where('tour_stop_services.is_active_assignment', true)->where($column, $id);
    }

    /** Écart : l'issue du service est connue et le validé reste sous l'attendu. */
    private static function gaps(Builder $query, string $validated): void
    {
        $query->whereHas('orderService', static fn (Builder $service) => $service->whereIn('status', (array) config('collections.gap_service_statuses')))
            ->whereRaw('order_service_collections.expected_amount > (SELECT COALESCE(SUM(gap.amount), 0) FROM collection_declarations AS gap
                WHERE gap.order_service_collection_id = order_service_collections.id AND gap.status = ?)', [$validated]);
    }
}
