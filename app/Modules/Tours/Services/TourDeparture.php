<?php

declare(strict_types=1);

namespace App\Modules\Tours\Services;

use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Models\TourReturn;
use App\Modules\Tours\Models\TourReturnLine;
use Illuminate\Database\Eloquent\Builder;

/**
 * Quand une tournée a-t-elle un retour ? Les règles, en un seul endroit, lues
 * en configuration (`mobile.returns`) :
 *
 * - **Partie** : une heure de départ est posée, ou son statut le dit à lui seul
 *   (`departed_tour_statuses`, `terminal_tour_statuses`) : une tournée mise « en
 *   cours » au back-office, sans heure, est partie — c'est la condition pour que
 *   le chauffeur déclare la fin du déchargement.
 * - **Clôturable** : le chauffeur a déclaré la fin et la tournée est partie, ou
 *   son statut est terminal. Un retour déjà clos ne se clôt pas deux fois.
 * - **Servie comme partie**, sans retour commencé : une heure de départ, ou un
 *   statut qui le dit à lui seul (`departed_tour_statuses`). Une tournée
 *   annulée sans être jamais partie n'a rien à rendre : ses colis sont au dépôt.
 * - **Restitutions seules** : le retour ne porte que ce qu'un ancien chauffeur a rendu.
 *   Le chauffeur courant n'a rien commencé : son camion **n'est pas attendu** au dépôt,
 *   pas plus qu'avant le départ, et il n'a pas de fin de déchargement à déclarer pour autant.
 */
final class TourDeparture
{
    public static function isTerminal(Tour $tour): bool
    {
        return in_array($tour->status->value, (array) config('mobile.returns.terminal_tour_statuses'), true);
    }

    public static function hasDeparted(Tour $tour): bool
    {
        return $tour->actual_start_at !== null || self::isTerminal($tour)
            || in_array($tour->status->value, (array) config('mobile.returns.departed_tour_statuses'), true);
    }

    public static function isClosable(Tour $tour, ?TourReturn $return): bool
    {
        if ($return?->reconciled_at !== null) {
            return false;
        }

        return self::isTerminal($tour) || ($return?->submitted_at !== null && self::hasDeparted($tour));
    }

    /**
     * Chaque scan ou confirmation du retour vient d'un autre compte que le chauffeur courant. Une ligne remise à zéro (le colis
     * est remonté dans le camion) ne dit rien ; un retour sans aucun scan, déclaré ou clos reste un retour ordinaire.
     */
    public static function restitutionsOnly(Tour $tour, ?TourReturn $return): bool
    {
        if ($return === null || $return->submitted_at !== null || $return->reconciled_at !== null) {
            return false;
        }
        $done = $return->lines->filter(static fn (TourReturnLine $line): bool => $line->unloaded_at !== null || $line->confirmed_at !== null);
        $driverUser = $tour->driver?->user_id;

        return $done->isNotEmpty() && $done->every(static fn (TourReturnLine $line): bool => $line->unloaded_by !== null && $line->unloaded_by !== $driverUser);
    }

    public static function truckNotExpected(Tour $tour, ?TourReturn $return): bool
    {
        return ! self::hasDeparted($tour) || (! self::isTerminal($tour) && self::restitutionsOnly($tour, $return));
    }

    /**
     * @param  Builder<Tour>  $tours
     * @return Builder<Tour>
     */
    public static function servedAsDeparted(Builder $tours): Builder
    {
        return $tours->where(static fn (Builder $tour) => $tour->whereNotNull('actual_start_at')
            ->orWhereIn('status', array_values((array) config('mobile.returns.departed_tour_statuses'))));
    }
}
