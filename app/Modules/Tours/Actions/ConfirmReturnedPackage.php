<?php

declare(strict_types=1);

namespace App\Modules\Tours\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Orders\Models\OrderServicePackage;
use App\Modules\PackageAnomalies\Services\ReturnAnomalies;
use App\Modules\Packages\Actions\StorePackageAtLocation;
use App\Modules\Packages\Models\Package;
use App\Modules\Stock\Models\StockLocation;
use App\Modules\Tours\Exceptions\ServicePackageConflict;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Models\TourReturn;
use App\Modules\Tours\Models\TourReturnLine;
use App\Modules\Tours\Services\LastLoads;
use App\Modules\Tours\Services\TourDeparture;
use App\Modules\Tours\Services\TruckCustody;
use App\Modules\Tours\Services\TruckLines;
use App\Shared\Support\AuditContext;
use Carbon\CarbonInterface;
use Illuminate\Support\Facades\DB;

/**
 * Le dépôt confirme physiquement un colis revenu d'une tournée : la chaîne de
 * garde se clôt sur la ligne (`order_service_packages.status` → « retourné »)
 * et la confirmation (état, motif, emplacement, heure de l'appareil) s'inscrit
 * sur la ligne du retour, à côté du scan du chauffeur.
 *
 * Le colis doit être dans le camion de cette tournée (`TruckLines::guard`) :
 * livré ou jamais chargé → conflit. Le camion du chauffeur courant n'est pas attendu
 * (`TourDeparture::truckNotExpected`) : un colis qu'il a chargé y reste, conflit ; seul celui resté
 * chez un chauffeur précédent se reprend (`TruckCustody`). La tournée partie, la confirmation peut
 * précéder le scan du chauffeur (réseau) : acceptée, l'écart est noté (`driverScanned: false`) ;
 * un état différent de celui du chauffeur aussi (`mismatch`). Un emplacement
 * donné range le colis (`StorePackageAtLocation`, audit `package.stored`).
 * Un colis déjà retourné et confirmé ne réécrit rien. Un colis de nouveau dans
 * le camion repart d'une ligne vide : la confirmation et le scan d'un cycle
 * précédent ne comptent plus. Audit `order_service_package.returned`. L'anomalie
 * du colis suit (`ReturnAnomalies`), sans jamais refuser la confirmation.
 */
final readonly class ConfirmReturnedPackage
{
    public function __construct(private WriteAuditLog $audit, private StorePackageAtLocation $store, private ReturnAnomalies $anomalies) {}

    /**
     * @param  array{returnable: list<string>, unloaded: string, returned: string, delivered: string}  $codes  codes `order_service_package` (configuration)
     */
    public function execute(OrderServicePackage $line, Tour $tour, string $condition, ?string $reason, ?StockLocation $location, ?CarbonInterface $at, array $codes, AuditContext $context): TourReturnLine
    {
        return DB::transaction(function () use ($line, $tour, $condition, $reason, $location, $at, $codes, $context): TourReturnLine {
            $locked = OrderServicePackage::whereKey($line->getKey())->lockForUpdate()->firstOrFail();
            $old = $locked->status;
            TruckLines::guard($locked, $tour, [...$codes['returnable'], $codes['unloaded'], $codes['returned']], $codes['delivered']);
            if (in_array($old, $codes['returnable'], true) && self::stillInTruck($locked, $tour)) {
                throw new ServicePackageConflict($locked, 'Ce colis est dans le camion d’une tournée en cours : il se décharge d’abord, le dépôt le confirme ensuite.');
            }

            $return = TourReturn::firstOrCreate(['tour_id' => $tour->id], ['organization_id' => $tour->organization_id, 'depot_id' => $tour->depot_id]);
            $confirmed = TourReturnLine::firstOrNew(['tour_return_id' => $return->id, 'order_service_package_id' => $locked->id], ['package_id' => $locked->package_id]);
            if ($old === $codes['returned'] && $confirmed->confirmed_at !== null) {
                return $confirmed;
            }
            if (in_array($old, $codes['returnable'], true)) {
                $confirmed->fill(TourReturnLine::NO_UNLOAD);
            }

            if ($location !== null) {
                // Verrouillé ici : l'emplacement vu est celui du moment, le rangement ne peut pas entrer en conflit.
                $package = Package::whereKey($locked->package_id)->lockForUpdate()->firstOrFail();
                $this->store->execute($package, $location, $package->current_stock_location_id, $context);
            }
            $reason = trim((string) $reason) === '' ? null : trim((string) $reason);
            $confirmed->fill([
                'confirmed_at' => now(), 'confirmed_at_device' => $at?->copy()->utc(), 'confirmed_by' => $context->user?->id,
                'confirm_condition' => $condition, 'confirm_reason' => $reason, 'stock_location_id' => $location?->id,
            ])->save();
            $locked->forceFill(['status' => $codes['returned']])->save();

            $scanned = $confirmed->unloaded_at !== null;
            $this->audit->execute($context->organizationId, $context->user, 'order_service_package.returned', $locked, ['status' => $old], [
                'status' => $codes['returned'], 'tourId' => $tour->id, 'condition' => $condition, 'reason' => $reason,
                'driverScanned' => $scanned, 'driverCondition' => $confirmed->unload_condition,
                'mismatch' => $scanned && $confirmed->unload_condition !== $condition,
                'locationId' => $location?->id, 'afterReconciliation' => $return->reconciled_at !== null,
            ], null, $context->ipAddress);
            $this->anomalies->confirmed($tour, $locked, $confirmed, $condition, $reason, $context);

            return $confirmed;
        });
    }

    private static function stillInTruck(OrderServicePackage $locked, Tour $tour): bool
    {
        if (! TourDeparture::truckNotExpected($tour, TourReturn::where('tour_id', $tour->id)->first())) {
            return false;
        }
        $last = LastLoads::of([$locked->id], true)[$locked->id] ?? null;

        return $last === null || ! TruckCustody::stranded($last, $tour);
    }
}
