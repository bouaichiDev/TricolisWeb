<?php

declare(strict_types=1);

namespace App\Modules\Tours\Services;

use App\Modules\Tours\DTOs\TourLoadFigures;

/**
 * Le calcul de {@see TourLoad}, sans base : ce qu'une tournée porte, à partir de
 * ses services actifs, de leurs lignes de colis et des colis (avec ancêtres).
 *
 * - un colis compte une fois, même servi par plusieurs services ;
 * - un colis dont un ancêtre est aussi porté ne compte pas : la palette pèse ses cartons ;
 * - un service sans colis compte son propre contenu déclaré, sauf s'il double un
 *   chargement de sa commande sur la tournée (le chargement recopie la commande) ;
 * - une mesure ≤ 0 ou absente rend le total incomplet (un minimum).
 */
final readonly class TourLoadSum
{
    /**
     * @param  list<string>  $loadingServiceIds  services (catalogue) de chargement
     * @param  list<string>  $offBoard  statuts de ligne : colis plus à bord (livré, déchargé, retourné)
     * @param  list<string>  $finalServices  statuts d'un service terminé
     */
    public function __construct(
        private array $loadingServiceIds,
        private array $offBoard,
        private array $finalServices,
    ) {}

    /**
     * @param  list<object>  $services  services actifs d'une tournée (id, order_id, service_id, weight, volume, package_count, status)
     * @param  array<string, list<object>>  $lines  service => ses lignes (package_id, status)
     * @param  array<string, object>  $packages  colis portés et leurs ancêtres (id, parent_package_id, weight, volume)
     * @param  list<string>  $notInTruck  colis retenus mais absents de ce camion : ignorés
     */
    public function of(array $services, array $lines, array $packages, array $notInTruck = []): TourLoadFigures
    {
        $carried = [];
        $pure = [];
        $perOrder = [];
        $loadedOrders = [];
        foreach ($services as $service) {
            $perOrder[$service->order_id] = ($perOrder[$service->order_id] ?? 0) + 1;
            if (($lines[$service->id] ?? []) === []) {
                $pure[] = $service;

                continue;
            }
            if ($this->isLoading($service)) {
                $loadedOrders[$service->order_id] = true;
            }
            foreach ($lines[$service->id] as $line) {
                $carried[$line->package_id][] = $line->status;
            }
        }

        $t = ['w' => 0.0, 'v' => 0.0, 'n' => 0, 'wc' => true, 'vc' => true, 'rw' => 0.0, 'rv' => 0.0, 'rn' => 0];
        foreach ($carried as $id => $statuses) {
            if ($this->insideCarried((string) $id, $carried, $packages) || in_array((string) $id, $notInTruck, true)) {
                continue;
            }
            $weight = (float) ($packages[$id]->weight ?? 0);
            $volume = (float) ($packages[$id]->volume ?? 0);
            $onBoard = array_intersect($statuses, $this->offBoard) === [];
            $this->add($t, 1, $weight, $volume, $onBoard);
            $t['wc'] = $t['wc'] && $weight > 0;
            $t['vc'] = $t['vc'] && $volume > 0;
        }

        foreach ($pure as $service) {
            // Le chargement recopie sa commande, et porte ses colis : son contenu et celui d'une prestation de la même commande
            // sans colis lié (sa livraison) sont les mêmes marchandises.
            if ($this->isLoading($service) ? $perOrder[$service->order_id] > 1 : isset($loadedOrders[$service->order_id])) {
                continue;
            }
            $count = (int) $service->package_count;
            $weight = (float) $service->weight;
            $volume = (float) $service->volume;
            $this->add($t, $count, $weight, $volume, ! in_array($service->status, $this->finalServices, true));
            // Des colis annoncés sans mesure : le total est un minimum. Une prestation pure (montage) ne porte rien.
            $t['wc'] = $t['wc'] && ($count === 0 || $weight > 0);
            $t['vc'] = $t['vc'] && ($count === 0 || $volume > 0);
        }

        return new TourLoadFigures(round($t['w'], 3), round($t['v'], 4), $t['n'], $t['wc'], $t['vc'], round($t['rw'], 3), round($t['rv'], 4), $t['rn']);
    }

    private function isLoading(object $service): bool
    {
        return in_array($service->service_id, $this->loadingServiceIds, true);
    }

    /**
     * @param  array<string, float|int|bool>  $t
     */
    private function add(array &$t, int $count, float $weight, float $volume, bool $onBoard): void
    {
        $weight = max(0.0, $weight);
        $volume = max(0.0, $volume);
        $t['n'] += $count;
        $t['w'] += $weight;
        $t['v'] += $volume;
        if ($onBoard) {
            $t['rn'] += $count;
            $t['rw'] += $weight;
            $t['rv'] += $volume;
        }
    }

    /**
     * Un ancêtre du colis est-il aussi porté ? La chaîne est suivie jusqu'au bout, sans boucler sur un cycle.
     *
     * @param  array<string, mixed>  $carried
     * @param  array<string, object>  $packages
     */
    private function insideCarried(string $id, array $carried, array $packages): bool
    {
        $seen = [$id => true];
        for ($parent = $packages[$id]->parent_package_id ?? null; $parent !== null && ! isset($seen[$parent]); $parent = $packages[$parent]->parent_package_id ?? null) {
            if (isset($carried[$parent])) {
                return true;
            }
            $seen[$parent] = true;
        }

        return false;
    }
}
