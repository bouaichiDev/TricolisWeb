<?php

declare(strict_types=1);

namespace App\Modules\Retention\Services;

use App\Modules\Retention\Models\RetentionHold;
use App\Shared\Database\MorphMap;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Ce qu'un gel protège au-delà de l'entité qu'il nomme : colis, ligne, service, tournée, réclamation, anomalie et retour se renvoient
 * les uns aux autres. Un pas de côté, sans point fixe : un gel sur un colis couvre sa ligne, son service, ses tournées, leurs
 * retours, ses anomalies et réclamations, mais pas les tournées d'un autre colis de ces tournées. Mieux vaut trop garder que perdre une trace.
 *
 * Lu à chaque tranche : les gels sont rares, et sans gel, aucune requête de plus.
 */
final class RetentionHoldScope
{
    /**
     * @return array<string, true> les références `type:id` couvertes
     */
    public function of(string $organizationId): array
    {
        $holds = RetentionHold::where('organization_id', $organizationId)->whereNull('released_at')->get(['entity_type', 'entity_id']);
        if ($holds->isEmpty()) {
            return [];
        }
        $held = static fn (string $type): array => $holds->where('entity_type', $type)->pluck('entity_id')->all();
        $inOrganization = static fn (string $table) => DB::table($table)->where('organization_id', $organizationId);

        $claims = $inOrganization('claims')->whereIn('id', $held(MorphMap::CLAIM))->get(['tour_id', 'order_service_id']);
        $anomalies = $inOrganization('package_anomalies')->whereIn('id', $held(MorphMap::PACKAGE_ANOMALY))->get(['tour_id', 'package_id']);
        $received = DB::table('reception_packages')->join('receptions', 'receptions.id', '=', 'reception_packages.reception_id')
            ->where('receptions.organization_id', $organizationId)->whereIn('receptions.id', $held(MorphMap::RECEPTION))->pluck('reception_packages.package_id');

        $tours = self::ids($held(MorphMap::TOUR), $claims->pluck('tour_id'), $anomalies->pluck('tour_id'), $inOrganization('tour_returns')->whereIn('id', $held(MorphMap::TOUR_RETURN))->pluck('tour_id'));
        $packages = self::ids($held(MorphMap::PACKAGE), $anomalies->pluck('package_id'), $received);
        $services = self::ids($claims->pluck('order_service_id'), DB::table('tour_stop_services')->join('tour_stops', 'tour_stops.id', '=', 'tour_stop_services.tour_stop_id')
            ->whereIn('tour_stops.tour_id', $tours)->pluck('tour_stop_services.order_service_id'));
        $lines = DB::table('order_service_packages')->where(static fn ($line) => $line->whereIn('package_id', $packages)->orWhereIn('order_service_id', $services))->get(['id', 'package_id', 'order_service_id']);
        $packages = self::ids($packages, $lines->pluck('package_id'));
        $services = self::ids($services, $lines->pluck('order_service_id'));
        $tours = self::ids($tours, DB::table('tour_stop_services')->join('tour_stops', 'tour_stops.id', '=', 'tour_stop_services.tour_stop_id')
            ->whereIn('tour_stop_services.order_service_id', $services)->pluck('tour_stops.tour_id'));

        return array_fill_keys([
            ...self::keys(MorphMap::TOUR, $tours),
            ...self::keys(MorphMap::PACKAGE, $packages),
            ...self::keys(MorphMap::ORDER_SERVICE, $services),
            ...self::keys(MorphMap::ORDER_SERVICE_PACKAGE, $lines->pluck('id')->all()),
            ...self::keys(MorphMap::RECEPTION, $held(MorphMap::RECEPTION)),
            ...self::keys(MorphMap::USER, $held(MorphMap::USER)),
            ...self::keys(MorphMap::MOBILE_OPERATION, $held(MorphMap::MOBILE_OPERATION)),
            ...self::keys(MorphMap::TOUR_RETURN, $inOrganization('tour_returns')->whereIn('tour_id', $tours)->pluck('id')->all()),
            ...self::keys(MorphMap::CLAIM, $inOrganization('claims')->where(static fn ($claim) => $claim->whereIn('tour_id', $tours)->orWhereIn('order_service_id', $services))->pluck('id')->merge($held(MorphMap::CLAIM))->all()),
            ...self::keys(MorphMap::PACKAGE_ANOMALY, $inOrganization('package_anomalies')->where(static fn ($anomaly) => $anomaly->whereIn('tour_id', $tours)->orWhereIn('package_id', $packages))->pluck('id')->all()),
        ], true);
    }

    /**
     * @param  iterable<int, string|null>  ...$groups
     * @return list<string>
     */
    private static function ids(iterable ...$groups): array
    {
        return array_values(array_unique(array_filter(array_merge(...array_map(static fn (iterable $group): array => $group instanceof Collection ? $group->all() : (array) $group, $groups)))));
    }

    /**
     * @param  list<string>  $ids
     * @return list<string>
     */
    private static function keys(string $type, array $ids): array
    {
        return array_map(static fn (string $id): string => $type.':'.$id, $ids);
    }
}
