<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync;

use App\Modules\Orders\Models\OrderServicePackage;
use App\Modules\Packages\Models\Package;
use App\Modules\Packages\Models\PackageOrderLine;
use App\Modules\Receptions\Actions\CheckReceptionPackage;
use App\Modules\Receptions\Enums\ReceptionPresence;
use App\Modules\Receptions\Models\ReceptionPackage;
use App\Modules\Stock\Models\StockLocation;
use App\Modules\Tours\Enums\TourStatus;
use Carbon\CarbonImmutable;
use Closure;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Collection;

/**
 * Le stock d'un dépôt : un colis y est s'il est rangé à un de ses
 * emplacements, ou s'il a été reçu dans une de ses réceptions encore dans la
 * fenêtre sans avoir été rangé ailleurs — et tant qu'il n'est pas parti : un colis
 * livré, ou dans un camion d'une tournée active (`mobile.depot.gone_statuses`,
 * `in_truck_statuses`), a quitté le dépôt. Un colis reçu non rangé sort aussi du flux avec
 * sa réception.
 *
 * Les emplacements n'ont pas d'horodatage : ceux du dépôt où l'on peut ranger
 * (`mobile.depot.storable_location_statuses`) sont servis en entier, à chaque
 * fois — l'appareil remplace sa liste.
 */
final class DepotStock
{
    /**
     * @return list<array<string, mixed>>
     */
    public function locations(string $depotId): array
    {
        return StockLocation::where('depot_id', $depotId)->whereIn('status', (array) config('mobile.depot.storable_location_statuses'))
            ->orderBy('location_code')->get()->map(static fn (StockLocation $location): array => PackageRows::location($location))->values()->all();
    }

    /**
     * @return array{packages: list<array<string, mixed>>, complete: bool, next: string|null}
     */
    public function page(string $organizationId, string $depotId, ?string $after, int $size): array
    {
        $packages = $this->atDepot($organizationId, $depotId)->when($after !== null, static fn ($query) => $query->where('id', '>', $after))
            ->orderBy('id')->limit($size + 1)->get();
        $complete = $packages->count() <= $size;
        $packages = $packages->take($size);

        return ['packages' => $this->rows($packages, $depotId), 'complete' => $complete, 'next' => $complete ? null : $packages->last()?->id];
    }

    /**
     * Les colis du dépôt touchés depuis `since` (colis, constat, contenu), et
     * les tombstones des colis qui ne sont plus au dépôt : reçus non rangés
     * dont la réception a quitté la fenêtre, ou colis d'une de ses réceptions
     * touchés depuis `since` qui n'y sont plus (constaté manquant après coup,
     * rangé ailleurs). L'appareil ignore une tombstone d'un colis qu'il n'a pas.
     *
     * @return array{packages: list<array<string, mixed>>, tombstones: list<array{type: string, id: string}>}
     */
    public function changes(string $organizationId, string $depotId, CarbonImmutable $since): array
    {
        $touched = $this->atDepot($organizationId, $depotId)->where(static fn (Builder $query) => $query->where('updated_at', '>=', $since)
            ->orWhereIn('id', ReceptionPackage::select('package_id')->where('updated_at', '>=', $since))
            ->orWhereIn('id', PackageOrderLine::select('package_id')->where('updated_at', '>=', $since)))->orderBy('id')->get();

        $left = $this->received($organizationId, $depotId, static fn (Builder $receptions) => ReceptionWindow::leftSince($receptions, $since))->pluck('package_id')
            ->merge($this->linkedTouched($organizationId, $depotId, $since))->merge($this->departed($organizationId, $depotId, $since))->unique();
        $stillHere = $this->atDepot($organizationId, $depotId)->whereIn('id', $left)->pluck('id');

        return [
            'packages' => $this->rows($touched, $depotId),
            'tombstones' => $left->diff($stillHere)->sort()->values()->map(static fn (string $id): array => ['type' => 'package', 'id' => $id])->all(),
        ];
    }

    /**
     * Le colis tel que l'appareil le voit, s'il est au dépôt.
     *
     * @return array<string, mixed>|null
     */
    public function row(string $organizationId, string $depotId, string $packageId): ?array
    {
        $package = $this->atDepot($organizationId, $depotId)->whereKey($packageId)->first();

        return $package === null ? null : $this->rows($package->newCollection([$package]), $depotId)[0];
    }

    /**
     * @return Builder<Package>
     */
    public function atDepot(string $organizationId, string $depotId): Builder
    {
        return Package::query()->whereHas('order', static fn (Builder $order) => $order->where('organization_id', $organizationId))
            ->whereNotIn('id', self::away())
            ->where(fn (Builder $here) => $here->whereIn('current_stock_location_id', StockLocation::select('id')->where('depot_id', $depotId))
                ->orWhere(fn (Builder $received) => $received->whereNull('current_stock_location_id')
                    ->whereIn('id', $this->received($organizationId, $depotId, ReceptionWindow::within(...)))));
    }

    /**
     * Les colis d'une réception de ce dépôt touchés depuis `since` que
     * l'appareil a pu avoir : déjà constatés (reçus puis manquants…) ou rangés
     * (puis déplacés). Un colis encore attendu et jamais rangé n'a jamais été
     * servi : pas de tombstone inutile.
     *
     * @return Collection<int, string>
     */
    private function linkedTouched(string $organizationId, string $depotId, CarbonImmutable $since): Collection
    {
        // Réceptions encore dans la fenêtre, ou sorties depuis le curseur : pas tout l'historique du dépôt.
        $recent = static fn (Builder $reception) => $reception->where(static fn (Builder $open) => $open->whereNotIn('status', CheckReceptionPackage::CLOSED)
            ->orWhere('closed_at', '>=', $since->copy()->subDays(DepotFeed::RECENT_DAYS)));

        return ReceptionPackage::whereHas('reception', static fn (Builder $reception) => $recent($reception->where('organization_id', $organizationId)->where('depot_id', $depotId)))
            ->where(static fn (Builder $seen) => $seen->where('presence', '!=', ReceptionPresence::EXPECTED->value)
                ->orWhereHas('package', static fn (Builder $package) => $package->whereNotNull('current_stock_location_id')))
            ->where(static fn (Builder $query) => $query->where('updated_at', '>=', $since)
                ->orWhereHas('package', static fn (Builder $package) => $package->where('updated_at', '>=', $since)))
            ->pluck('package_id');
    }

    /**
     * Les colis de ce dépôt (rangés à un de ses emplacements, ou d'une de ses
     * réceptions) partis depuis `since` : chargés dans un camion.
     *
     * @return Collection<int, string>
     */
    private function departed(string $organizationId, string $depotId, CarbonImmutable $since): Collection
    {
        $mine = Package::select('id')->whereHas('order', static fn (Builder $order) => $order->where('organization_id', $organizationId))
            ->where(static fn (Builder $here) => $here->whereIn('current_stock_location_id', StockLocation::select('id')->where('depot_id', $depotId))
                ->orWhereIn('id', ReceptionPackage::select('package_id')->whereHas('reception', static fn (Builder $reception) => $reception->where('depot_id', $depotId))));

        return OrderServicePackage::whereIn('status', [...self::codes('gone_statuses'), ...self::codes('in_truck_statuses')])
            ->where('updated_at', '>=', $since)->whereIn('package_id', $mine)->pluck('package_id');
    }

    /**
     * Les colis hors du dépôt : livrés (pour de bon), ou dans un camion — chargés,
     * refusés, non livrés — tant que leur tournée est active. Une tournée
     * terminée ou annulée rend ses colis non livrés au stock du dépôt.
     *
     * @return Builder<OrderServicePackage>
     */
    private static function away(): Builder
    {
        $active = array_map(static fn (TourStatus $status): string => $status->value, [TourStatus::PLANNED, TourStatus::CONFIRMED, TourStatus::IN_PROGRESS]);

        return OrderServicePackage::select('package_id')->where(static fn (Builder $line) => $line->whereIn('status', self::codes('gone_statuses'))
            ->orWhere(static fn (Builder $truck) => $truck->whereIn('status', self::codes('in_truck_statuses'))
                ->whereHas('orderService.tourStopServices', static fn (Builder $planned) => $planned->where('is_active_assignment', true)
                    ->whereHas('tourStop.tour', static fn (Builder $tour) => $tour->whereIn('status', $active)))));
    }

    /** @return list<string> */
    private static function codes(string $key): array
    {
        return array_values((array) config("mobile.depot.{$key}"));
    }

    /**
     * @param  Closure(Builder): Builder  $receptions
     * @return Builder<ReceptionPackage>
     */
    private function received(string $organizationId, string $depotId, Closure $receptions): Builder
    {
        return ReceptionPackage::select('package_id')->where('presence', ReceptionPresence::RECEIVED->value)
            ->whereHas('reception', static fn (Builder $reception) => $receptions($reception->where('organization_id', $organizationId)->where('depot_id', $depotId)));
    }

    /**
     * @param  Collection<int, Package>  $packages
     * @return list<array<string, mixed>>
     */
    private function rows(Collection $packages, string $depotId): array
    {
        $packages->load([
            'order:id,order_number,customer_id', 'order.customer:id,code,name', 'packageOrderLines.orderLine:id,name,article_code',
            'packageType:id,name', 'groupingType:id,name',
        ]);
        $receptions = ReceptionPackage::with('reception.customer:id,code,name')->whereIn('package_id', $packages->pluck('id'))
            ->where('presence', ReceptionPresence::RECEIVED->value)->whereHas('reception', static fn (Builder $reception) => $reception->where('depot_id', $depotId))
            ->orderBy('id')->get()->keyBy('package_id');
        $codes = StockLocation::whereIn('id', $packages->pluck('current_stock_location_id')->filter())->pluck('location_code', 'id');

        return $packages->map(static fn (Package $package): array => PackageRows::package(
            $package, $receptions->get($package->id)?->reception, $codes->get((string) $package->current_stock_location_id),
        ))->values()->all();
    }
}
