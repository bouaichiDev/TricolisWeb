<?php

declare(strict_types=1);

namespace App\Modules\PackageAnomalies\Actions;

use App\Modules\PackageAnomalies\Exceptions\PackageAnomalyConflict;
use App\Modules\PackageAnomalies\Models\PackageAnomaly;
use App\Modules\PackageAnomalies\Services\AnomalyStockHold;
use App\Modules\PackageAnomalies\Support\AnomalyCodes;
use App\Modules\Packages\Models\Package;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;

/**
 * Un responsable constate qu'un colis régularisé est revenu. Sans ligne à confirmer (jamais parti en
 * tournée, déjà clos), le dépôt n'a aucun geste qui ouvre « réapparu » : le colis resterait retenu pour
 * toujours. La décision reste la même ensuite : « retrouvé » sur cette anomalie lève la retenue. Elle
 * reprend les liens de la régularisation : une ligne encore attendue passera par la confirmation du dépôt.
 * **Aucun effet sur le stock comptable.** Une anomalie du même type déjà ouverte est rendue, sans doublon.
 */
final readonly class ReportReappearedPackage
{
    /** @var list<string> */
    private const array LINKS = ['order_service_package_id', 'tour_id', 'tour_return_line_id', 'depot_id'];

    public function __construct(private OpenPackageAnomaly $open) {}

    public function execute(Package $package, string $reason, AuditContext $context): PackageAnomaly
    {
        return DB::transaction(function () use ($package, $reason, $context): PackageAnomaly {
            Package::whereKey($package->id)->lockForUpdate()->firstOrFail();
            $regularized = PackageAnomaly::where('package_id', $package->id)->where(AnomalyStockHold::regularizedHolds(...))->latest('resolved_at')->first()
                ?? throw PackageAnomalyConflict::notRegularized();
            $links = array_filter($regularized->only(self::LINKS), static fn (?string $link): bool => $link !== null);

            return $this->open->execute($package->id, AnomalyCodes::reappeared(), PackageAnomaly::SOURCE_MANUAL, $reason, $context, $links);
        });
    }
}
