<?php

declare(strict_types=1);

namespace App\Modules\PackageAnomalies\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\PackageAnomalies\Models\PackageAnomaly;
use App\Modules\PackageAnomalies\Support\AnomalyCodes;
use App\Modules\Packages\Models\Package;
use App\Modules\Stock\Models\StockLocation;
use App\Shared\Support\AuditContext;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;

/**
 * Ouvre une anomalie sur un colis. **Aucun effet sur le stock comptable** : ni solde,
 * ni mouvement ; c'est tout le propos.
 *
 * Idempotente : une anomalie du même type déjà non résolue est rendue, sans doublon
 * (`wasRecentlyCreated` à faux), complétée de ce qu'on ne savait pas encore d'elle
 * (tournée, ligne) : ouverte à la main avant la clôture, elle en devient l'anomalie.
 * L'index unique tranche deux ouvertures simultanées, l'une reçoit l'autre.
 */
final readonly class OpenPackageAnomaly
{
    /** @var list<string> */
    private const array LINKS = ['order_service_package_id', 'tour_id', 'tour_return_line_id', 'depot_id'];

    public function __construct(private WriteAuditLog $audit) {}

    /**
     * @param  array<string, string|null>  $links  `order_service_package_id`, `tour_id`, `tour_return_line_id`, `depot_id`
     */
    public function execute(string $packageId, string $type, string $source, ?string $reason, AuditContext $context, array $links = []): PackageAnomaly
    {
        return DB::transaction(function () use ($packageId, $type, $source, $reason, $context, $links): PackageAnomaly {
            $existing = $this->unresolved($packageId, $type);
            if ($existing !== null) {
                return $this->complete($existing, $links);
            }

            try {
                $anomaly = PackageAnomaly::create([
                    ...array_intersect_key($links, array_flip(self::LINKS)),
                    'organization_id' => $context->organizationId, 'package_id' => $packageId, 'anomaly_type' => $type, 'status' => AnomalyCodes::open(), 'source' => $source,
                    'depot_id' => $links['depot_id'] ?? $this->depotOf($packageId), 'opened_by' => $context->user?->id, 'opened_at' => now(), 'reason' => $reason,
                ]);
            } catch (UniqueConstraintViolationException) {
                return $this->complete($this->unresolved($packageId, $type) ?? PackageAnomaly::where('package_id', $packageId)->where('anomaly_type', $type)->latest('opened_at')->firstOrFail(), $links);
            }

            $this->audit->execute($context->organizationId, $context->user, 'package_anomaly.opened', $anomaly, null, [
                'status' => $anomaly->status, 'type' => $type, 'source' => $source, 'reason' => $reason, 'packageId' => $packageId,
                'tourId' => $anomaly->tour_id, 'servicePackageId' => $anomaly->order_service_package_id,
            ], null, $context->ipAddress);

            return $anomaly;
        });
    }

    private function unresolved(string $packageId, string $type): ?PackageAnomaly
    {
        return PackageAnomaly::where('package_id', $packageId)->where('anomaly_type', $type)->whereIn('status', AnomalyCodes::unresolved())->lockForUpdate()->first();
    }

    /**
     * @param  array<string, string|null>  $links
     */
    private function complete(PackageAnomaly $anomaly, array $links): PackageAnomaly
    {
        foreach (self::LINKS as $column) {
            if ($anomaly->getAttribute($column) === null && ($links[$column] ?? null) !== null) {
                $anomaly->setAttribute($column, $links[$column]);
            }
        }
        // Le rattachement à une tournée ne change pas la décision en cours : pas de nouvelle version.
        $anomaly->save();

        return $anomaly;
    }

    /** Le dépôt où le colis est rangé, sinon celui de sa commande. */
    private function depotOf(string $packageId): ?string
    {
        $package = Package::with('order:id,depot_id')->findOrFail($packageId);
        $here = $package->current_stock_location_id === null ? null : StockLocation::whereKey($package->current_stock_location_id)->value('depot_id');

        return $here ?? $package->order?->depot_id;
    }
}
