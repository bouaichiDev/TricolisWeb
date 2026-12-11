<?php

declare(strict_types=1);

namespace App\Modules\Tours\Services;

use App\Modules\Organizations\Models\Organization;
use App\Modules\Planning\Services\LoadingServices;
use Illuminate\Support\Facades\DB;

/**
 * Les lectures communes au calcul de charge ({@see TourLoad}, {@see TourStopLoads}) :
 * lignes de colis des services, colis et leurs ancêtres, services de chargement.
 * Par paquets de 1 000 identifiants : une liste de tournées garde un nombre fixe de requêtes.
 */
final readonly class TourLoadRows
{
    public function __construct(private LoadingServices $loading) {}

    /**
     * @param  list<string>  $serviceIds
     * @return array<string, list<object>> service => ses lignes
     */
    public function lines(array $serviceIds): array
    {
        $byService = [];
        foreach (array_chunk($serviceIds, 1000) as $chunk) {
            foreach (DB::table('order_service_packages')->whereIn('order_service_id', $chunk)->get(['order_service_id', 'package_id', 'status']) as $line) {
                $byService[$line->order_service_id][] = $line;
            }
        }

        return $byService;
    }

    /**
     * Les colis et tous leurs ancêtres : un carton peut être dans une palette elle-même sur une autre.
     *
     * @param  list<string>  $ids
     * @return array<string, object>
     */
    public function packagesWithAncestors(array $ids): array
    {
        $found = [];
        while ($ids !== []) {
            foreach (array_chunk($ids, 1000) as $chunk) {
                foreach (DB::table('packages')->whereIn('id', $chunk)->get(['id', 'parent_package_id', 'weight', 'volume']) as $package) {
                    $found[$package->id] = $package;
                }
            }
            $parents = array_filter(array_map(static fn (object $package): ?string => $package->parent_package_id, $found));
            $ids = array_values(array_diff(array_unique($parents), array_keys($found)));
        }

        return $found;
    }

    /**
     * @return list<string>
     */
    public function loadingServiceIds(string $organizationId): array
    {
        $organization = Organization::find($organizationId);

        return $organization === null ? [] : $this->loading->serviceIds($organization);
    }
}
