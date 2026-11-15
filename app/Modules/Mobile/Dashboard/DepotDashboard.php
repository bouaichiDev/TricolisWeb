<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Dashboard;

use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

/**
 * Le tableau de bord d'un dépôt : flux de la période, état actuel, opérations en attente, actions prioritaires.
 * Calculé par requêtes agrégées et gardé `depot.dashboard.cache_seconds` par dépôt et période ; la réponse porte
 * l'heure de calcul (`computedAt`), que l'appareil affiche toujours (docs/depot/palettes-emplacements-dashboard.md).
 */
final readonly class DepotDashboard
{
    public function __construct(private ReceptionStats $receptions, private StorageStats $storage, private TourStats $tours, private FlowStats $flows) {}

    /** @return array<string, mixed> */
    public function for(string $organizationId, string $depotId, DashboardPeriod $period): array
    {
        $key = 'depot-dashboard:'.$depotId.':'.$period->kind.':'.$period->from->toDateString().':'.$period->to->toDateString();

        return Cache::remember($key, max(0, (int) config('depot.dashboard.cache_seconds', 60)), fn (): array => $this->compute($organizationId, $depotId, $period));
    }

    /** @return array<string, mixed> */
    private function compute(string $organizationId, string $depotId, DashboardPeriod $period): array
    {
        $receptions = $this->receptions->compute($depotId, $period, $period->from->utc()->toDateTimeString());
        $storage = $this->storage->compute($organizationId, $depotId);
        $tours = $this->tours->compute($organizationId, $depotId, $period);
        $issues = $this->issues($organizationId, $depotId);

        return [
            'depotId' => $depotId,
            'period' => $period->toArray(),
            'computedAt' => now()->toIso8601String(),
            'receptions' => $receptions,
            'storage' => $storage,
            'preparation' => $tours['preparation'],
            'shipping' => $tours['shipping'],
            'issues' => $issues,
            // Les actions prioritaires non nulles, dans l'ordre d'urgence ; chacune dit l'écran à ouvrir.
            'alerts' => array_values(array_filter([
                ['code' => 'departures_at_risk', 'count' => $tours['alerts']['departuresAtRisk'], 'target' => 'tours'],
                ['code' => 'late_receptions', 'count' => $receptions['late'], 'target' => 'receptions'],
                ['code' => 'refused_to_handle', 'count' => $receptions['refusedInOpenReceptions'], 'target' => 'receptions'],
                ['code' => 'unplaced_packages', 'count' => $storage['packagesUnplaced'], 'target' => 'store'],
                ['code' => 'unplaced_pallets', 'count' => $storage['palletsUnplaced'], 'target' => 'pallets'],
                ['code' => 'incomplete_preparations', 'count' => $tours['alerts']['incompletePreparations'], 'target' => 'tours'],
                ['code' => 'provisional_to_reconcile', 'count' => $issues['provisional'], 'target' => 'provisional'],
                ['code' => 'pickups_waiting', 'count' => $issues['pickups'], 'target' => 'pickups'],
                ['code' => 'transfers_to_receive', 'count' => $issues['transfersToReceive'], 'target' => 'transfers'],
                ['code' => 'transfers_to_ship', 'count' => $issues['transfersToShip'], 'target' => 'transfers'],
                ['code' => 'inventory_gaps_to_review', 'count' => $issues['inventoryGaps'], 'target' => 'inventories'],
                ['code' => 'open_anomalies', 'count' => $issues['anomalies'], 'target' => null],
                ['code' => 'open_claims', 'count' => $issues['claims'], 'target' => null],
            ], static fn (array $alert): bool => $alert['count'] > 0)),
        ];
    }

    /** Anomalies de colis non résolues du dépôt, réclamations non closes des commandes du dépôt. @return array<string, int> */
    private function issues(string $organizationId, string $depotId): array
    {
        $resolved = array_values(array_intersect_key((array) config('package_anomalies.statuses'), array_flip(['found', 'regularized'])));

        return [
            'anomalies' => DB::table('package_anomalies')->where('organization_id', $organizationId)->where('depot_id', $depotId)->whereNotIn('status', $resolved)->count(),
            // Colis sans fiche en attente de rapprochement (objectif 3) : état actuel du dépôt.
            'provisional' => DB::table('provisional_packages')->where('organization_id', $organizationId)->where('depot_id', $depotId)->where('status', 'pending')->count(),
            ...$this->flows->counts($organizationId, $depotId),
            'claims' => DB::table('claims')->join('orders', 'orders.id', '=', 'claims.order_id')->where('claims.organization_id', $organizationId)
                ->where('orders.depot_id', $depotId)->whereNull('claims.closed_at')->count(),
        ];
    }
}
