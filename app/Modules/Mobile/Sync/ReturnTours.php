<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync;

use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Models\TourReturn;
use App\Modules\Tours\Services\TourDeparture;
use Illuminate\Database\Eloquent\Builder;

/**
 * Les tournées dont le retour reste à traiter, pour les instantanés du dépôt
 * et du chauffeur :
 *
 * - retour commencé et pas clos, **quel que soit son âge** : l'oublier cacherait
 *   des colis pour de bon ;
 * - sans retour commencé, parties (`TourDeparture::servedAsDeparted`) dans les
 *   `mobile.returns.window_days` derniers jours : à l'appelant de ne garder que
 *   celles qui ont encore des colis dans le camion ;
 * - côté dépôt seulement (`$withUnconfirmed`), retour clos dont un colis non
 *   retrouvé attend encore sa confirmation : on peut le retrouver plus tard.
 */
final class ReturnTours
{
    /**
     * @param  Builder<Tour>  $tours
     * @return Builder<Tour>
     */
    public static function toHandle(Builder $tours, bool $withUnconfirmed): Builder
    {
        $since = today()->subDays((int) config('mobile.returns.window_days', 7))->toDateString();

        return $tours->where(static fn (Builder $tour) => $tour
            ->whereHas('tourReturn', static fn (Builder $return) => $return->whereNull('reconciled_at'))
            ->orWhere(static fn (Builder $fresh) => TourDeparture::servedAsDeparted($fresh->whereDoesntHave('tourReturn')->where('tour_date', '>=', $since)))
            ->when($withUnconfirmed, static fn (Builder $query) => $query->orWhereHas('tourReturn', static fn (Builder $return) => self::withUnconfirmed($return))));
    }

    /**
     * @param  Builder<TourReturn>  $returns
     * @return Builder<TourReturn>
     */
    private static function withUnconfirmed(Builder $returns): Builder
    {
        $codes = ReturnCodes::all();

        return $returns->whereNotNull('reconciled_at')->whereHas('lines', static fn (Builder $line) => $line->whereNull('confirmed_at')
            ->whereHas('orderServicePackage', static fn (Builder $package) => $package->whereIn('status', [...$codes['returnable'], $codes['unloaded']])));
    }
}
