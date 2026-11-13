<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync;

use App\Modules\Collections\Services\CollectionRows;
use App\Modules\Orders\Models\OrderServiceContact;
use App\Modules\Planning\Models\TourRouteEstimate;
use App\Modules\ProofOfDelivery\Models\ProofOfDelivery;
use App\Modules\Tours\Actions\AdvanceTourStop;
use App\Modules\Tours\Models\ServiceExecution;
use App\Modules\Tours\Models\TourStop;
use App\Modules\Tours\Models\TourStopService;
use App\Modules\Tours\Services\ServiceArticles;
use Illuminate\Support\Collection;

/**
 * Les arrêts des tournées du chauffeur : ordre, statut, heures, adresse et
 * instructions, et pour chaque service actif son créneau, ses instructions, sa commande et son donneur d'ordre (un arrêt peut en
 * regrouper plusieurs), et ses contacts **utiles** (nom, téléphone, rôle) — pas d'e-mail ni d'autre donnée personnelle sur l'appareil.
 * Il n'y a pas de destinataire en base en dehors du contact du service : l'application n'en invente pas.
 * `collection` : ce qu'il y a à encaisser sur le service (`CollectionRows`), ou `null`.
 * `estimate` : l'horaire estimé de l'arrêt (`RouteEstimateRows`), ou `null`.
 */
final class StopRows
{
    /**
     * Les arrêts de ces tournées (ou le seul `$stopId`, pour la réponse d'une opération).
     *
     * @param  list<string>  $tourIds
     * @param  array<string, TourRouteEstimate>|null  $estimates  estimés déjà lus ({@see RouteEstimateRows::forTours()})
     * @return list<array<string, mixed>>
     */
    public static function forTours(array $tourIds, ?string $stopId = null, ?array $estimates = null): array
    {
        $stops = TourStop::with([
            'address',
            'services' => static fn ($planned) => $planned->where('is_active_assignment', true)->orderBy('sequence_within_stop'),
            'services.orderService.service:id,code,name,default_duration_minutes', 'services.orderService.contacts', 'services.orderService.order:id,order_number,customer_id,worker_remark', 'services.orderService.order.customer:id,name',
        ])->whereIn('tour_id', $tourIds)->when($stopId !== null, static fn ($query) => $query->whereKey($stopId))->orderBy('tour_id')->orderBy('sequence')->get();
        $executions = ServiceExecution::with('items')->whereIn('tour_stop_id', $stops->pluck('id'))->get()->groupBy('tour_stop_id');
        $serviceIds = $stops->flatMap(static fn (TourStop $stop) => $stop->services->pluck('order_service_id'))->unique()->values()->all();
        $articles = ServiceArticles::of($serviceIds);
        $collections = CollectionRows::of($serviceIds);
        $proofs = ProofOfDelivery::whereIn('tour_stop_id', $stops->pluck('id'))->get(['tour_stop_id', 'order_service_id'])
            ->map(static fn (ProofOfDelivery $proof): string => $proof->tour_stop_id.'|'.$proof->order_service_id)->flip();

        $estimated = collect($estimates ?? RouteEstimateRows::forTours($tourIds))->flatMap(static fn ($estimate): array => RouteEstimateRows::stops($estimate));

        return $stops->map(static fn (TourStop $stop): array => [
            ...self::stop($stop, ($executions->get($stop->id) ?? collect())->keyBy('order_service_id'), $proofs, $articles, $collections),
            'estimate' => $estimated->get($stop->id),
        ])->values()->all();
    }

    /**
     * @param  Collection<string, ServiceExecution>  $executions
     * @param  Collection<string, int>  $proofs  clés « arrêt|service » des preuves enregistrées
     * @param  Collection<string, list<array<string, mixed>>>  $articles  articles par service
     * @param  Collection<string, array<string, mixed>>|null  $collections  encaissements par service
     * @return array<string, mixed>
     */
    public static function stop(TourStop $stop, Collection $executions, Collection $proofs, Collection $articles, ?Collection $collections = null): array
    {
        $address = $stop->address;

        return [
            'id' => $stop->id, 'tourId' => $stop->tour_id, 'sequence' => $stop->sequence, 'status' => $stop->status->value,
            // Les gestes permis depuis le statut de l'arrêt (cycle d'`AdvanceTourStop`) : l'application n'en code aucun.
            'can' => [
                'arrive' => in_array($stop->status, AdvanceTourStop::ARRIVE_FROM, true), 'complete' => in_array($stop->status, AdvanceTourStop::COMPLETE_FROM, true),
                'skip' => in_array($stop->status, AdvanceTourStop::SKIP_FROM, true),
            ],
            'plannedArrivalAt' => $stop->planned_arrival_at?->toIso8601String(), 'plannedDepartureAt' => $stop->planned_departure_at?->toIso8601String(),
            'actualArrivalAt' => $stop->actual_arrival_at?->toIso8601String(), 'actualDepartureAt' => $stop->actual_departure_at?->toIso8601String(),
            'address' => [
                'name' => $address?->name, 'line1' => $address?->address_line_1, 'line2' => $address?->address_line_2, 'floor' => $address?->floor,
                'postalCode' => $address?->postal_code, 'city' => $address?->city, 'country' => $address?->country,
                'latitude' => $address?->latitude === null ? null : (float) $address->latitude, 'longitude' => $address?->longitude === null ? null : (float) $address->longitude,
                'instructions' => $address?->instructions, 'timeWindowFrom' => $address?->time_window_from, 'timeWindowTo' => $address?->time_window_to,
            ],
            'services' => self::services($stop, $executions, $proofs, $articles, $collections ?? collect()),
        ];
    }

    /**
     * Un service est chronométré quand ses données lui donnent une durée
     * (prévue sur le service commandé, ou par défaut sur le type de service).
     *
     * @param  Collection<string, ServiceExecution>  $executions
     * @param  Collection<string, int>  $proofs
     * @param  Collection<string, list<array<string, mixed>>>  $articles
     * @param  Collection<string, array<string, mixed>>  $collections
     * @return list<array<string, mixed>>
     */
    private static function services(TourStop $stop, Collection $executions, Collection $proofs, Collection $articles, Collection $collections): array
    {
        return $stop->services->map(static fn (TourStopService $line): array => [
            'articles' => $articles->get($line->order_service_id, []),
            'proofRecorded' => $proofs->has($stop->id.'|'.$line->order_service_id),
            'timed' => ($line->orderService?->required_time_minutes ?? 0) > 0 || ($line->orderService?->service?->default_duration_minutes ?? 0) > 0,
            'execution' => ($execution = $executions->get((string) $line->orderService?->id)) === null ? null : [
                'startedAt' => ($execution->started_at_device ?? $execution->started_at)->toIso8601String(),
                'endedAt' => ($execution->ended_at_device ?? $execution->ended_at)?->toIso8601String(),
                'durationMinutes' => $execution->durationMinutes(), 'durationSource' => $execution->durationSource(),
                'items' => $execution->items->map(static fn ($item): array => [
                    'orderLineId' => $item->order_line_id, 'done' => (float) $item->quantity_done, 'notDone' => (float) $item->quantity_not_done,
                    'missing' => (float) $item->quantity_missing, 'damaged' => (float) $item->quantity_damaged, 'reason' => $item->reason,
                ])->values()->all(),
            ],
            'id' => $line->orderService?->id, 'number' => $line->orderService?->service_number, 'name' => $line->orderService?->service?->name, 'code' => $line->orderService?->service?->code,
            'order' => ($order = $line->orderService?->order) === null ? null : ['id' => $order->id, 'number' => $order->order_number, 'customer' => $order->customer?->name, 'remark' => $order->worker_remark],
            'quantity' => $line->orderService === null ? null : (float) $line->orderService->quantity, 'unit' => $line->orderService?->unit, 'plannedMinutes' => $line->orderService?->required_time_minutes,
            'status' => $line->orderService?->status?->value,
            'requestedFrom' => $line->orderService?->requested_from?->toIso8601String(), 'requestedTo' => $line->orderService?->requested_to?->toIso8601String(),
            'instructions' => $line->orderService?->instructions,
            'collection' => $collections->get((string) $line->order_service_id),
            'contacts' => ($line->orderService?->contacts ?? collect())->map(static fn (OrderServiceContact $contact): array => [
                'name' => trim($contact->first_name_snapshot.' '.$contact->last_name_snapshot),
                'phone' => $contact->mobile_snapshot ?? $contact->phone_snapshot,
                'role' => $contact->contact_role?->value, 'primary' => (bool) $contact->is_primary,
            ])->values()->all(),
        ])->values()->all();
    }
}
