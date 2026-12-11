<?php

declare(strict_types=1);

namespace App\Modules\Retention\Services;

use App\Modules\Claims\Models\Claim;
use App\Modules\PackageAnomalies\Models\PackageAnomaly;
use App\Modules\PackageAnomalies\Support\AnomalyCodes;
use App\Shared\Database\MorphMap;
use Illuminate\Support\Facades\DB;

/**
 * Ce que la rétention ne touche jamais : ce qui concerne une anomalie de colis non résolue, une réclamation ouverte
 * (`closed_at` vide), un retour de tournée non clos (`reconciled_at` vide) ou un gel explicite. Une tournée est
 * concernée par ce qui la nomme, et par ce qui porte sur ses services ou ses colis. Tout est lu dans l'organisation.
 *
 * Un gel couvre aussi ce qui se rattache à son entité (`RetentionHoldScope`). Une référence est `type:id`. Gel ou anomalie levés, la ligne
 * repasse à la prochaine exécution.
 */
final readonly class RetentionGuard
{
    public function __construct(private RetentionHoldScope $scope) {}

    /**
     * @param  array<string, list<string>>  $references  type => identifiants
     * @return array<string, true> les références protégées
     */
    public function shielded(string $organizationId, array $references): array
    {
        $references = array_map(static fn (array $ids): array => array_values(array_unique($ids)), array_filter($references));

        return array_fill_keys([
            ...$this->tours($organizationId, $references[MorphMap::TOUR] ?? []),
            ...$this->packages($organizationId, $references[MorphMap::PACKAGE] ?? []),
            ...self::prefixed(MorphMap::CLAIM, Claim::where('organization_id', $organizationId)->whereNull('closed_at')->whereKey($references[MorphMap::CLAIM] ?? [])->pluck('id')->all()),
            ...self::prefixed(MorphMap::PACKAGE_ANOMALY, $this->openAnomalies($organizationId)->whereKey($references[MorphMap::PACKAGE_ANOMALY] ?? [])->pluck('id')->all()),
            ...self::prefixed(MorphMap::TOUR_RETURN, DB::table('tour_returns')->where('organization_id', $organizationId)->whereNull('reconciled_at')->whereIn('id', $references[MorphMap::TOUR_RETURN] ?? [])->pluck('id')->all()),
            ...$this->holds($organizationId, $references),
        ], true);
    }

    /**
     * @param  list<string>  $ids
     * @return list<string>
     */
    private function tours(string $organizationId, array $ids): array
    {
        if ($ids === []) {
            return [];
        }
        $services = DB::table('tour_stop_services')->join('tour_stops', 'tour_stops.id', '=', 'tour_stop_services.tour_stop_id')
            ->whereIn('tour_stops.tour_id', $ids)->get(['tour_stops.tour_id', 'tour_stop_services.order_service_id']);
        $tourOfService = $services->groupBy('order_service_id')->map(static fn ($rows) => $rows->pluck('tour_id')->all());
        $serviceIds = $tourOfService->keys()->all();
        $lines = DB::table('order_service_packages')->whereIn('order_service_id', $serviceIds)->get(['order_service_id', 'package_id']);
        $concerned = [];

        foreach ($this->openAnomalies($organizationId)->where(static fn ($query) => $query->whereIn('tour_id', $ids)->orWhereIn('package_id', $lines->pluck('package_id')))->get(['tour_id', 'package_id']) as $anomaly) {
            $concerned[] = $anomaly->tour_id;
            foreach ($lines->where('package_id', $anomaly->package_id) as $line) {
                array_push($concerned, ...$tourOfService[$line->order_service_id]);
            }
        }
        foreach (Claim::where('organization_id', $organizationId)->whereNull('closed_at')->where(static fn ($query) => $query->whereIn('tour_id', $ids)->orWhereIn('order_service_id', $serviceIds))->get(['tour_id', 'order_service_id']) as $claim) {
            $concerned[] = $claim->tour_id;
            array_push($concerned, ...($tourOfService[$claim->order_service_id] ?? []));
        }
        array_push($concerned, ...DB::table('tour_returns')->where('organization_id', $organizationId)->whereNull('reconciled_at')->whereIn('tour_id', $ids)->pluck('tour_id')->all());

        return self::prefixed(MorphMap::TOUR, array_values(array_intersect($ids, $concerned)));
    }

    /**
     * @param  list<string>  $ids
     * @return list<string>
     */
    private function packages(string $organizationId, array $ids): array
    {
        if ($ids === []) {
            return [];
        }

        return self::prefixed(MorphMap::PACKAGE, [
            ...$this->openAnomalies($organizationId)->whereIn('package_id', $ids)->pluck('package_id')->all(),
            ...DB::table('tour_return_lines')->join('tour_returns', 'tour_returns.id', '=', 'tour_return_lines.tour_return_id')
                ->where('tour_returns.organization_id', $organizationId)->whereNull('tour_returns.reconciled_at')
                ->whereIn('tour_return_lines.package_id', $ids)->pluck('tour_return_lines.package_id')->all(),
        ]);
    }

    /**
     * @param  array<string, list<string>>  $references
     * @return list<string>
     */
    private function holds(string $organizationId, array $references): array
    {
        $covered = $references === [] ? [] : $this->scope->of($organizationId);
        $held = [];
        foreach ($references as $type => $ids) {
            foreach ($ids as $id) {
                if (isset($covered[$type.':'.$id])) {
                    $held[] = $type.':'.$id;
                }
            }
        }

        return $held;
    }

    private function openAnomalies(string $organizationId): mixed
    {
        return PackageAnomaly::where('organization_id', $organizationId)->whereIn('status', AnomalyCodes::unresolved());
    }

    /**
     * @param  list<string>  $ids
     * @return list<string>
     */
    private static function prefixed(string $type, array $ids): array
    {
        return array_map(static fn (string $id): string => $type.':'.$id, $ids);
    }
}
