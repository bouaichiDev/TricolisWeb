<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync;

use App\Modules\Receptions\Actions\CheckReceptionPackage;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Builder;

/**
 * La fenêtre d'un dépôt : ses réceptions ouvertes, et celles clôturées depuis
 * moins de `DepotFeed::RECENT_DAYS` jours. Les réceptions comme les colis reçus
 * non rangés en dépendent ; l'appareil applique la même règle
 * (`settings.receptionWindowDays`).
 */
final class ReceptionWindow
{
    /**
     * @template TBuilder of Builder
     *
     * @param  TBuilder  $receptions
     * @return TBuilder
     */
    public static function within(Builder $receptions): Builder
    {
        return $receptions->where(static fn (Builder $open) => $open->whereNotIn('status', CheckReceptionPackage::CLOSED)
            ->orWhere('closed_at', '>=', now()->subDays(DepotFeed::RECENT_DAYS)));
    }

    /**
     * Les réceptions sorties de la fenêtre entre `since` et maintenant.
     *
     * @template TBuilder of Builder
     *
     * @param  TBuilder  $receptions
     * @return TBuilder
     */
    public static function leftSince(Builder $receptions, CarbonInterface $since): Builder
    {
        return $receptions->whereIn('status', CheckReceptionPackage::CLOSED)
            ->where('closed_at', '>=', $since->copy()->subDays(DepotFeed::RECENT_DAYS))
            ->where('closed_at', '<', now()->subDays(DepotFeed::RECENT_DAYS));
    }
}
