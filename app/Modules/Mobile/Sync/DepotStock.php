<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync;

use App\Modules\DepotFlows\Queries\DepotTransferRows;
use App\Modules\PackageAnomalies\Models\PackageAnomaly;
use App\Modules\PackageAnomalies\Services\AnomalyStockHold;
use App\Modules\Packages\Models\Package;
use App\Modules\Receptions\Actions\CheckReceptionPackage;
use App\Modules\Receptions\Enums\ReceptionCondition;
use App\Modules\Receptions\Enums\ReceptionPresence;
use App\Modules\Receptions\Models\ReceptionPackage;
use App\Modules\Stock\Models\StockLocation;
use Carbon\CarbonImmutable;
use Closure;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Config;
use Illuminate\Support\Facades\DB;

/**
 * Le stock d'un dépôt : un colis y est s'il est rangé à un de ses
 * emplacements, ou s'il a été reçu dans une de ses réceptions encore dans la
 * fenêtre sans avoir été rangé ailleurs — et tant qu'il n'est pas ailleurs
 * (`DepotStockAway` : livré, dans un camion, déchargé pas encore confirmé, non
 * retrouvé), ni retenu par une anomalie (`AnomalyStockHold` : introuvable, régularisé) ;
 * confirmé au retour (« retourné »), il y est. Un colis reçu non rangé sort aussi du
 * flux avec sa réception.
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
        // Par la clé primaire : sinon MySQL part des commandes, lit tous les colis de l'organisation et trie, à chaque page (1,8 s → 70 ms sur 80 000 colis).
        $packages = $this->atDepot($organizationId, $depotId)->forceIndex('PRIMARY')->when($after !== null, static fn ($query) => $query->where('id', '>', $after))
            ->orderBy('id')->limit($size + 1)->get();
        $complete = $packages->count() <= $size;
        $packages = $packages->take($size);

        return ['packages' => $this->rows($packages, $depotId), 'complete' => $complete, 'next' => $complete ? null : $packages->last()?->id];
    }

    /**
     * Les colis du dépôt touchés depuis `since` (colis, constat, contenu, ligne de service), et
     * les tombstones des colis qui ne sont plus au dépôt : reçus non rangés
     * dont la réception a quitté la fenêtre, ou colis d'une de ses réceptions
     * touchés depuis `since` qui n'y sont plus (constaté manquant après coup,
     * rangé ailleurs), ou supprimés (`DeletedPackages`). L'appareil ignore une
     * tombstone d'un colis qu'il n'a pas.
     *
     * @return array{packages: list<array<string, mixed>>, tombstones: list<array{type: string, id: string}>}
     */
    public function changes(string $organizationId, string $depotId, CarbonImmutable $since): array
    {
        $touched = (new Package)->newCollection(self::touchedSince($organizationId, $since)->chunk(Config::integer('mobile.sync.id_chunk'))
            ->flatMap(fn (Collection $ids) => $this->atDepot($organizationId, $depotId)->whereIn('id', $ids->values())->orderBy('id')->get()->all())->all());

        $left = $this->received($organizationId, $depotId, static fn (Builder $receptions) => ReceptionWindow::leftSince($receptions, $since))->pluck('package_id')
            ->merge($this->linkedTouched($organizationId, $depotId, $since))->merge(DepotStockAway::leftSince($organizationId, $depotId, $since))
            ->merge(DeletedPackages::since($organizationId, $since))->unique();
        $stillHere = $left->chunk(Config::integer('mobile.sync.id_chunk'))->flatMap(fn (Collection $ids) => $this->atDepot($organizationId, $depotId)->whereIn('id', $ids->values())->pluck('id'));

        return [
            'packages' => $this->rows($touched, $depotId),
            'tombstones' => $left->diff($stillHere)->sort()->values()->map(static fn (string $id): array => ['type' => 'package', 'id' => $id])->all(),
        ];
    }

    /**
     * Les colis de l'organisation touchés depuis `since`, d'abord à part : réunis par des `OR` sur la requête du stock, ces cinq lectures
     * interdisaient tout index et parcouraient tous les colis de l'organisation à chaque passage. Chaque source part de sa date, puis
     * remonte à l'organisation par la commande du colis : ce qu'une autre organisation a touché ne pèse ni sur ce passage ni sur ses listes d'identifiants.
     *
     * @return Collection<int, string>
     */
    private static function touchedSince(string $organizationId, CarbonImmutable $since): Collection
    {
        $ofPackages = static fn (string $table) => DB::table($table)->join('packages', 'packages.id', '=', "{$table}.package_id")->join('orders', 'orders.id', '=', 'packages.order_id')
            ->where('orders.organization_id', $organizationId)->where("{$table}.updated_at", '>=', $since)->pluck("{$table}.package_id");

        return Package::join('orders', 'orders.id', '=', 'packages.order_id')->where('orders.organization_id', $organizationId)->where('packages.updated_at', '>=', $since)->pluck('packages.id')
            ->merge($ofPackages('reception_packages'))
            ->merge($ofPackages('package_order_lines'))
            // Une ligne de service changée : le colis a pu revenir au dépôt (confirmé au retour de tournée).
            ->merge($ofPackages('order_service_packages'))
            // Une anomalie résolue : le colis revient au stock opérationnel.
            ->merge(PackageAnomaly::where('organization_id', $organizationId)->where('updated_at', '>=', $since)->pluck('package_id'))
            ->unique()->sort()->values();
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
            ->whereNotIn('id', DepotStockAway::packages())
            ->whereNotIn('id', AnomalyStockHold::packages())
            // Expédié vers un autre dépôt (transfert) et pas revenu : plus ici, même lié à une réception récente.
            ->whereNotIn('id', DepotTransferRows::departed($depotId))
            ->where(fn (Builder $here) => $here->whereIn('current_stock_location_id', StockLocation::select('id')->where('depot_id', $depotId))
                ->orWhere(fn (Builder $received) => $received->whereNull('current_stock_location_id')
                    ->whereIn('id', $this->received($organizationId, $depotId, ReceptionWindow::within(...))))
                // Sur une palette active du dépôt, pas encore placée : le colis est là.
                ->orWhereIn('id', DB::table('pallet_packages')->join('pallets', 'pallets.id', '=', 'pallet_packages.pallet_id')
                    ->where('pallets.depot_id', $depotId)->where('pallets.status', 'active')->select('pallet_packages.package_id')));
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
     * @param  Closure(Builder): Builder  $receptions
     * @return Builder<ReceptionPackage>
     */
    private function received(string $organizationId, string $depotId, Closure $receptions): Builder
    {
        // Un colis refusé a été présenté mais n'est pas entré au dépôt.
        return ReceptionPackage::select('package_id')->where('presence', ReceptionPresence::RECEIVED->value)
            ->where('condition', '!=', ReceptionCondition::REFUSED->value)
            ->whereHas('reception', static fn (Builder $reception) => $receptions($reception->where('organization_id', $organizationId)->where('depot_id', $depotId)));
    }

    /**
     * @param  Collection<int, Package>  $packages
     * @return list<array<string, mixed>>
     */
    private function rows(Collection $packages, string $depotId): array
    {
        // Par paquets (`mobile.sync.id_chunk`) : un curseur ancien peut toucher des milliers de colis.
        return $packages->chunk(Config::integer('mobile.sync.id_chunk'))->flatMap(fn (Collection $chunk): array => $this->chunkRows($chunk, $depotId))->values()->all();
    }

    /**
     * @param  Collection<int, Package>  $packages
     * @return list<array<string, mixed>>
     */
    private function chunkRows(Collection $packages, string $depotId): array
    {
        $packages->load([
            'order:id,order_number,customer_id', 'order.customer:id,code,name', 'packageOrderLines.orderLine:id,name,article_code',
            'packageType:id,name', 'groupingType:id,name', 'activeBarcodes:id,package_id,code',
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
