<?php

declare(strict_types=1);

namespace App\Modules\Tours\Services;

use App\Modules\Audit\Models\AuditLog;
use App\Modules\Orders\Models\OrderServicePackage;
use App\Modules\Tours\Exceptions\ServicePackageConflict;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Models\TourStopService;
use App\Shared\Database\MorphMap;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Support\Collection as SupportCollection;

/**
 * Les colis d'une tournée vus du camion : ceux de ses services encore
 * planifiés activement, et ceux chargés dessus (le dernier audit de chargement
 * dit sur quelle tournée) même si leur service a été replanifié depuis — le
 * colis est physiquement dans ce camion, il doit pouvoir en descendre.
 */
final class TruckLines
{
    public const string LOADED_ACTION = 'order_service_package.loaded';

    /**
     * @return Builder<OrderServicePackage>
     */
    public static function of(Tour $tour): Builder
    {
        $loaded = self::loadAudits(collect([$tour]))->select('entity_id')->where('new_values->tourId', $tour->id);

        return OrderServicePackage::query()->where(static fn (Builder $line) => $line->whereIn('id', $loaded)
            ->orWhereHas('orderService.tourStopServices', static fn (Builder $planned) => self::plannedOn($planned, $tour)));
    }

    /**
     * Sous verrou : le colis est-il dans le camion de **cette** tournée, dans un
     * état accepté ? Un colis livré, ou jamais chargé, n'y est pas ; il doit
     * avoir été chargé en dernier sur cette tournée, ou, sans aucun chargement
     * audité, être d'un service planifié activement dessus. Sinon conflit.
     *
     * @param  list<string>  $accepted
     */
    public static function guard(OrderServicePackage $locked, Tour $tour, array $accepted, string $delivered): void
    {
        if (! in_array($locked->status, $accepted, true)) {
            throw new ServicePackageConflict($locked, $locked->status === $delivered
                ? 'Ce colis a été livré : il n’est plus dans le camion, il ne revient pas au dépôt.'
                : 'Ce colis n’a jamais été chargé : il est resté au dépôt, il n’est pas dans le camion.');
        }
        $on = self::loadedOn([$locked->id])[$locked->id] ?? null;
        $planned = static fn (): bool => OrderServicePackage::whereKey($locked->getKey())
            ->whereHas('orderService.tourStopServices', static fn (Builder $line) => self::plannedOn($line, $tour))->exists();
        if ($on !== null ? $on !== $tour->id : ! $planned()) {
            throw new ServicePackageConflict($locked, 'Ce colis a été chargé sur une autre tournée : il n’est pas dans ce camion.');
        }
    }

    /**
     * Les colis encore dans le camion : dans un état « à décharger »
     * (`mobile.returns.returnable`), chargés en dernier sur cette tournée.
     *
     * @param  list<string>  $returnable
     * @return Collection<int, OrderServicePackage>
     */
    public static function inTruck(Tour $tour, array $returnable): Collection
    {
        $lines = self::of($tour)->with('package:id,barcode')->whereIn('status', $returnable)->get();
        $on = self::loadedOn($lines->modelKeys());

        return $lines->filter(static fn (OrderServicePackage $line): bool => ($on[$line->id] ?? null) === $tour->id)->values();
    }

    /**
     * Comme `inTruck`, en comptant aussi un colis sans aucun chargement audité
     * mais planifié sur cette tournée (même règle que `guard`) : à la clôture,
     * dans le doute, un colis est dans le camion plutôt qu'au stock.
     *
     * @param  list<string>  $returnable
     * @return Collection<int, OrderServicePackage>
     */
    public static function onBoard(Tour $tour, array $returnable): Collection
    {
        $lines = self::of($tour)->with('package:id,barcode')->whereIn('status', $returnable)->get();
        $on = self::loadedOn($lines->modelKeys());

        return $lines->filter(static fn (OrderServicePackage $line): bool => ($on[$line->id] ?? $tour->id) === $tour->id)->values();
    }

    /**
     * Les lignes dont le dernier chargement est sur l'une de ces tournées (même
     * organisation), avec cette tournée. Une ligne rechargée ailleurs n'y est plus.
     *
     * @param  SupportCollection<int, Tour>  $tours
     * @return array<string, string> ligne => tournée
     */
    public static function lastLoadedOn(SupportCollection $tours): array
    {
        if ($tours->isEmpty()) {
            return [];
        }
        $ids = $tours->pluck('id')->flip();
        $candidates = self::loadAudits($tours)->whereIn('new_values->tourId', $tours->pluck('id')->all())->distinct()->pluck('entity_id')->all();

        return array_filter(self::loadedOn($candidates), static fn (?string $tourId): bool => $tourId !== null && $ids->has($tourId));
    }

    /**
     * Les chargements audités qui peuvent concerner ces tournées : bornés par
     * organisation, action et date (index `organization_id, created_at`) pour
     * que le coût ne suive pas tout l'historique. On ne charge pas une tournée
     * longtemps avant sa date : celle de la plus ancienne, moins
     * `mobile.returns.audit_margin_days`. Une tournée sans date ne borne rien.
     *
     * @param  SupportCollection<int, Tour>  $tours
     * @return Builder<AuditLog>
     */
    private static function loadAudits(SupportCollection $tours): Builder
    {
        $dates = $tours->map(static fn (Tour $tour) => $tour->tour_date);
        $since = $dates->contains(null) ? null : $dates->min()->copy()->subDays((int) config('mobile.returns.audit_margin_days'))->startOfDay();

        return AuditLog::where('organization_id', $tours->first()->organization_id)->where('action', self::LOADED_ACTION)
            ->where('entity_type', MorphMap::ORDER_SERVICE_PACKAGE)
            ->when($since !== null, static fn (Builder $audits) => $audits->where('created_at', '>=', $since));
    }

    /**
     * Pour chaque ligne, la tournée de son dernier chargement (audit).
     *
     * @param  list<string>  $lineIds
     * @return array<string, string|null>
     */
    public static function loadedOn(array $lineIds): array
    {
        return AuditLog::where('action', self::LOADED_ACTION)->where('entity_type', MorphMap::ORDER_SERVICE_PACKAGE)->whereIn('entity_id', $lineIds)
            ->orderBy('created_at')->orderBy('id')->get(['entity_id', 'new_values'])
            ->mapWithKeys(static fn (AuditLog $audit): array => [$audit->entity_id => $audit->new_values['tourId'] ?? null])->all();
    }

    /**
     * @param  Builder<TourStopService>  $planned
     * @return Builder<TourStopService>
     */
    private static function plannedOn(Builder $planned, Tour $tour): Builder
    {
        return $planned->where('is_active_assignment', true)->whereHas('tourStop', static fn (Builder $stop) => $stop->where('tour_id', $tour->id));
    }
}
