<?php

declare(strict_types=1);

namespace App\Modules\Tours\Services;

use App\Modules\Audit\Models\AuditLog;
use App\Modules\Orders\Models\OrderServicePackage;
use App\Modules\Tours\Exceptions\ServicePackageConflict;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Models\TourStopService;
use App\Shared\Database\MorphMap;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Support\Collection as SupportCollection;
use Illuminate\Support\Facades\Config;
use Illuminate\Support\Facades\DB;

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
        // Corrélé, pas une liste préalable : ligne par ligne, par l'index (type, entité). Les opérations visent une ligne ou un
        // code-barres ; lire d'abord tous les chargements du mois coûtait 1,5 s à chaque déchargement.
        $loaded = self::loadAudits(collect([$tour]))->select(DB::raw('1'))->whereColumn('audit_logs.entity_id', 'order_service_packages.id')->where('new_values->tourId', $tour->id);

        return OrderServicePackage::query()->where(static fn (Builder $line) => $line->whereExists($loaded)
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
     * `$statuses` part des lignes dans ces états : une semaine de tournées parties, c'est des
     * dizaines de milliers de lignes presque toutes livrées, et le mois d'audit à parcourir
     * coûtait 2 s à chaque retour servi, donc à chaque confirmation du dépôt.
     *
     * @param  SupportCollection<int, Tour>  $tours
     * @param  list<string>|null  $statuses
     * @return array<string, string> ligne => tournée
     */
    public static function lastLoadedOn(SupportCollection $tours, ?array $statuses = null): array
    {
        if ($tours->isEmpty()) {
            return [];
        }
        $ids = $tours->pluck('id')->flip();
        $audits = static fn (): Builder => self::loadAudits($tours)->whereIn('new_values->tourId', $tours->pluck('id')->all());
        $candidates = $statuses === null
            ? $audits()->distinct()->pluck('entity_id')->all()
            : self::candidates($tours, $statuses)->chunk(Config::integer('mobile.sync.id_chunk'))
                ->flatMap(static fn (SupportCollection $ids) => $audits()->whereIn('entity_id', $ids->values())->distinct()->pluck('entity_id'))->all();

        return array_filter(self::loadedOn($candidates), static fn (?string $tourId): bool => $tourId !== null && $ids->has($tourId));
    }

    /**
     * Les lignes de cette organisation dans ces états, modifiées depuis le début de la période (une ligne ne
     * change pas d'état avant son chargement) : ni les autres organisations ni l'historique ne pèsent.
     *
     * @param  SupportCollection<int, Tour>  $tours
     * @param  list<string>  $statuses
     * @return SupportCollection<int, string>
     */
    private static function candidates(SupportCollection $tours, array $statuses): SupportCollection
    {
        $since = self::since($tours);

        return OrderServicePackage::query()->join('order_services', 'order_services.id', '=', 'order_service_packages.order_service_id')
            ->join('orders', 'orders.id', '=', 'order_services.order_id')->where('orders.organization_id', $tours->first()->organization_id)
            ->whereIn('order_service_packages.status', $statuses)
            ->when($since !== null, static fn ($lines) => $lines->where('order_service_packages.updated_at', '>=', $since))
            ->pluck('order_service_packages.id');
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
        $since = self::since($tours);

        return AuditLog::where('organization_id', $tours->first()->organization_id)->where('action', self::LOADED_ACTION)
            ->where('entity_type', MorphMap::ORDER_SERVICE_PACKAGE)
            ->when($since !== null, static fn (Builder $audits) => $audits->where('created_at', '>=', $since));
    }

    /**
     * @param  SupportCollection<int, Tour>  $tours
     */
    private static function since(SupportCollection $tours): ?CarbonInterface
    {
        $dates = $tours->map(static fn (Tour $tour) => $tour->tour_date);

        return $dates->contains(null) ? null : $dates->min()->copy()->subDays((int) config('mobile.returns.audit_margin_days'))->startOfDay();
    }

    /**
     * Pour chaque ligne, la tournée de son dernier chargement (audit).
     *
     * @param  list<string>  $lineIds
     * @return array<string, string|null>
     */
    public static function loadedOn(array $lineIds): array
    {
        // Par paquets : une semaine de tournées parties porte des dizaines de milliers de lignes, trop pour une seule liste de paramètres.
        $on = [];
        foreach (array_chunk($lineIds, Config::integer('mobile.sync.id_chunk')) as $chunk) {
            $audits = AuditLog::where('action', self::LOADED_ACTION)->where('entity_type', MorphMap::ORDER_SERVICE_PACKAGE)->whereIn('entity_id', $chunk)
                ->orderBy('created_at')->orderBy('id')->get(['entity_id', 'new_values']);
            foreach ($audits as $audit) {
                $on[$audit->entity_id] = $audit->new_values['tourId'] ?? null;
            }
        }

        return $on;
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
