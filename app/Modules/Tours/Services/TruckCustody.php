<?php

declare(strict_types=1);

namespace App\Modules\Tours\Services;

use App\Modules\Audit\Models\AuditLog;
use App\Modules\Orders\Models\OrderServicePackage;
use App\Modules\Tours\Models\Tour;
use Illuminate\Database\Eloquent\Collection;

/**
 * Qui a physiquement un colis chargé, quand la tournée a changé de chauffeur. Seul le dernier chargement audité le dit : son compte
 * et son camion. Rester sur la même tournée ne suffit pas à dire que le colis a changé de mains :
 *
 * - **même camion** : le colis est à bord, le nouveau chauffeur le trouve ; son scan est le transfert (`LoadServicePackage`) ;
 * - **autre camion, ou camion inconnu** : le colis est resté avec le chauffeur précédent. Le nouveau ne le prend ni ne le livre. Issues :
 *   le précédent le restitue (`RestituteServicePackage`), ou le dépôt le reprend physiquement (`ConfirmReturnedPackage`), qui le sert pour cela.
 *
 * Un chargement sans compte n'est pas une preuve contre le chauffeur courant : rien n'est refusé en son nom.
 */
final class TruckCustody
{
    public const string STRANDED = 'Ce colis est resté dans le camion du chauffeur précédent : il doit le restituer au dépôt, ou le dépôt le reprendre, avant que vous le chargiez.';

    public static function stranded(AuditLog $load, Tour $tour): bool
    {
        if ($load->user_id === null || $load->user_id === $tour->driver?->user_id) {
            return false;
        }
        $vehicle = $load->new_values['vehicleId'] ?? null;

        return $vehicle === null || $vehicle !== $tour->vehicle_id;
    }

    /**
     * Ces lignes, sans celles restées chez le chauffeur précédent : ce dont le chauffeur courant répond. Le dépôt, lui, les
     * voit toutes : à la clôture du retour, un colis resté chez le précédent n'a pas été retrouvé.
     *
     * @param  Collection<int, OrderServicePackage>  $lines
     * @return Collection<int, OrderServicePackage>
     */
    public static function withDriver(Collection $lines, Tour $tour): Collection
    {
        $loads = LastLoads::of($lines->modelKeys());

        return $lines->reject(static fn (OrderServicePackage $line): bool => isset($loads[$line->id]) && self::stranded($loads[$line->id], $tour))->values();
    }
}
