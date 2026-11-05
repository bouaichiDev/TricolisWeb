<?php

declare(strict_types=1);

namespace App\Modules\PackageAnomalies\Services;

use App\Modules\Audit\Models\AuditLog;
use App\Modules\Orders\Models\OrderServicePackage;
use App\Modules\PackageAnomalies\Models\PackageAnomaly;
use App\Modules\PackageAnomalies\Support\AnomalyCodes;
use App\Modules\Tours\Exceptions\ServicePackageConflict;
use App\Shared\Database\MorphMap;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Query\Builder as QueryBuilder;
use Illuminate\Support\Carbon;

/**
 * Ce que l'anomalie fait au stock **opérationnel** (jamais au stock comptable) :
 *
 * - introuvable ou réapparu, non résolu : hors de la vue du dépôt (`DepotStock`) ;
 * - retrouvé : de retour, rien ne le retient plus ;
 * - régularisé : hors de la vue pour de bon, quel que soit l'état de sa ligne ; seule
 *   une anomalie « réapparu » retrouvée depuis l'y ramène ;
 * - endommagé, non résolu : physiquement au dépôt, il y reste affiché ;
 * - ce qui le retient refuse de le remettre en circulation (préparation à « prêt »,
 *   chargement), comme tout type de `blocks_circulation_types`. Signaler reste possible.
 *   Un fait physique antérieur à une anomalie encore ouverte n'est pas une remise en circulation : voir `assertCirculates`.
 */
final class AnomalyStockHold
{
    public const string BLOCKED = 'Ce colis est en anomalie : un responsable doit statuer avant de le remettre en circulation.';

    /**
     * Les colis que l'anomalie retire du stock opérationnel.
     *
     * @return Builder<PackageAnomaly>
     */
    public static function packages(): Builder
    {
        return PackageAnomaly::query()->select('package_id')->where(self::holding(...));
    }

    public static function isHeld(string $packageId): bool
    {
        return self::packages()->where('package_id', $packageId)->exists();
    }

    /** Retenu par une régularisation : seule une « réapparu » retrouvée l'en sortira. */
    public static function isRegularizedHeld(string $packageId): bool
    {
        return PackageAnomaly::where('package_id', $packageId)->where(self::regularizedHolds(...))->exists();
    }

    /**
     * Sous verrou de la ligne, dans l'action qui la remet en circulation. Si le geste a physiquement eu lieu
     * (`$physicallyAt`, l'heure de l'appareil, que l'appelant ne donne que jugeable) après le dernier passage à « prêt » et
     * avant l'ouverture de tout ce qui le retient, il n'est pas refusé : le colis était déjà parti. Ces anomalies sont rendues, à
     * l'appelant de les en informer. L'heure n'autorise jamais à passer une régularisation : la sortie du stock est actée.
     *
     * @return Collection<int, PackageAnomaly>
     */
    public static function assertCirculates(OrderServicePackage $line, ?CarbonInterface $physicallyAt = null): Collection
    {
        $blocking = PackageAnomaly::where('package_id', $line->package_id)->where(static fn (Builder $query) => self::holding($query)
            ->orWhere(static fn (Builder $open) => $open->whereIn('status', AnomalyCodes::unresolved())->whereIn('anomaly_type', AnomalyCodes::blocksCirculationTypes())))->get();

        if ($blocking->isNotEmpty() && ! self::precedes($blocking, $line, $physicallyAt)) {
            throw new ServicePackageConflict($line, self::BLOCKED);
        }

        return $blocking;
    }

    /**
     * @param  Collection<int, PackageAnomaly>  $blocking
     */
    private static function precedes(Collection $blocking, OrderServicePackage $line, ?CarbonInterface $at): bool
    {
        if ($at === null || $blocking->contains(static fn (PackageAnomaly $anomaly): bool => $anomaly->status === AnomalyCodes::regularized())
            || ! $blocking->every(static fn (PackageAnomaly $anomaly): bool => $at->lt($anomaly->opened_at))) {
            return false;
        }
        // Verrouillée : le passage à « prêt » validé juste avant le verrou de la ligne compte.
        $ready = AuditLog::where('entity_type', MorphMap::ORDER_SERVICE_PACKAGE)->where('entity_id', $line->id)->where('action', 'order_service_package.prepared')
            ->where('new_values->status', (string) config('mobile.driver.loading.ready'))->sharedLock()->max('created_at');

        return $ready !== null && $at->gte(Carbon::parse($ready)->subMinutes((int) config('mobile.driver.clock_skew_minutes')));
    }

    /**
     * @param  Builder<PackageAnomaly>  $query
     * @return Builder<PackageAnomaly>
     */
    private static function holding(Builder $query): Builder
    {
        return $query->where(static fn (Builder $held) => $held
            ->where(static fn (Builder $open) => $open->whereIn('status', AnomalyCodes::unresolved())->whereIn('anomaly_type', AnomalyCodes::holdsStockTypes()))
            ->orWhere(self::regularizedHolds(...)));
    }

    /**
     * Une régularisation qu'une anomalie « réapparu » retrouvée depuis n'a pas levée.
     *
     * @param  Builder<PackageAnomaly>  $query
     * @return Builder<PackageAnomaly>
     */
    public static function regularizedHolds(Builder $query): Builder
    {
        return $query->where('status', AnomalyCodes::regularized())->whereNotExists(static fn (QueryBuilder $later) => $later->selectRaw('1')->from('package_anomalies as later')
            ->whereColumn('later.package_id', 'package_anomalies.package_id')
            ->where('later.anomaly_type', AnomalyCodes::reappeared())->where('later.status', AnomalyCodes::found())
            // Les horodatages sont à la seconde : deux cycles dans la même seconde se confondaient. Un réapparu ne répond qu'à une
            // régularisation créée avant lui ; l'ULID donne cet ordre, même à la seconde près.
            ->whereColumn('later.opened_at', '>=', 'package_anomalies.resolved_at')->whereColumn('later.id', '>', 'package_anomalies.id'));
    }
}
