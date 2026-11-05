<?php

declare(strict_types=1);

namespace App\Modules\Tours\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Orders\Models\OrderServicePackage;
use App\Modules\Tours\Exceptions\ServicePackageConflict;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Models\TourReturn;
use App\Modules\Tours\Models\TourReturnLine;
use App\Modules\Tours\Services\LastLoads;
use App\Modules\Tours\Services\TruckCustody;
use App\Modules\Tours\Services\TruckLines;
use App\Shared\Support\AuditContext;
use Carbon\CarbonInterface;
use Illuminate\Support\Facades\DB;

/**
 * Au retour, le chauffeur décharge un colis de son camion au dépôt : la chaîne
 * de garde continue sur la ligne (`order_service_packages.status`) — chargé,
 * refusé ou non livré → « déchargé », à confirmer par le dépôt — et le scan
 * (état, motif, heure de l'appareil) s'inscrit sur la ligne du retour de la
 * tournée (`tour_return_lines`), créé au premier colis.
 *
 * Le colis doit être dans **ce** camion : chargé en dernier sur cette
 * tournée, ou, sans aucun chargement audité, d'un service planifié dessus ;
 * sinon conflit. Un colis resté chez le chauffeur précédent (`TruckCustody`) ne se
 * décharge qu'en son nom : la restitution. Un colis livré, ou jamais chargé, ne se décharge pas
 * (conflit, état inchangé). Un colis déjà déchargé ou déjà retourné (le dépôt
 * a confirmé avant que le scan n'arrive) ne régresse jamais : le scan tardif
 * est seulement noté s'il manquait, un second scan ne réécrit rien. Un colis
 * de nouveau dans le camion (retourné, re-préparé, rechargé sur cette tournée)
 * commence un nouveau cycle : le scan et la confirmation du précédent sont
 * remplacés. Le rejeu d'une même opération est tenu par le journal. Audit
 * `order_service_package.unloaded` (ancien et nouvel état, tournée, état
 * constaté, motif, scan tardif).
 */
final readonly class UnloadServicePackage
{
    public function __construct(private WriteAuditLog $audit) {}

    /**
     * @param  array{returnable: list<string>, unloaded: string, returned: string, delivered: string}  $codes  codes `order_service_package` (configuration)
     */
    public function execute(OrderServicePackage $line, Tour $tour, string $condition, ?string $reason, ?CarbonInterface $at, array $codes, AuditContext $context): TourReturnLine
    {
        return DB::transaction(function () use ($line, $tour, $condition, $reason, $at, $codes, $context): TourReturnLine {
            $locked = OrderServicePackage::whereKey($line->getKey())->lockForUpdate()->firstOrFail();
            $old = $locked->status;
            $back = in_array($old, [$codes['unloaded'], $codes['returned']], true);

            TruckLines::guard($locked, $tour, [...$codes['returnable'], $codes['unloaded'], $codes['returned']], $codes['delivered']);
            if (! $back) {
                $last = LastLoads::of([$locked->id], true)[$locked->id] ?? null;
                if ($last !== null && $last->user_id !== $context->user?->id && TruckCustody::stranded($last, $tour)) {
                    throw new ServicePackageConflict($locked, TruckCustody::STRANDED);
                }
            }

            $return = TourReturn::firstOrCreate(['tour_id' => $tour->id], ['organization_id' => $tour->organization_id, 'depot_id' => $tour->depot_id]);
            $unloaded = TourReturnLine::firstOrNew(['tour_return_id' => $return->id, 'order_service_package_id' => $locked->id], ['package_id' => $locked->package_id]);
            if ($back && $unloaded->unloaded_at !== null) {
                return $unloaded;
            }
            if (! $back) {
                $unloaded->fill(TourReturnLine::NO_CONFIRMATION);
            }

            $reason = trim((string) $reason) === '' ? null : trim((string) $reason);
            $unloaded->fill([
                'unloaded_at' => now(), 'unloaded_at_device' => $at?->copy()->utc(), 'unloaded_by' => $context->user?->id,
                'unload_condition' => $condition, 'unload_reason' => $reason,
            ])->save();
            if (! $back) {
                $locked->forceFill(['status' => $codes['unloaded']])->save();
            }
            $this->audit->execute($context->organizationId, $context->user, 'order_service_package.unloaded', $locked, ['status' => $old],
                ['status' => $locked->status, 'tourId' => $tour->id, 'condition' => $condition, 'reason' => $reason, 'late' => $back], null, $context->ipAddress);

            return $unloaded;
        });
    }
}
