<?php

declare(strict_types=1);

namespace App\Modules\Planning\TomTom;

use App\Modules\Addresses\Models\Address;
use App\Modules\Planning\DTOs\RouteLeg;
use Illuminate\Support\Facades\Log;

/**
 * TomTom derrière les services historiques (`RoutingService`, `RouteGeometryService`,
 * `GeocodingService`) : `null` quand l'organisation n'a pas choisi TomTom pour cet
 * usage — le fournisseur historique répond alors, inchangé.
 *
 * Un échec typé est journalisé (sans clé) et rendu comme « inconnu » : les services
 * historiques rendent déjà `[]` / `false` dans ce cas.
 */
final readonly class TomTomProvider
{
    public function __construct(
        private TomTomAccounts $accounts,
        private TomTomRouting $routing,
        private TomTomGeocoder $geocoder,
    ) {}

    /**
     * @param  list<array{0: float, 1: float}>  $points
     * @return list<RouteLeg>|null tout ou rien ; `null` si TomTom n'est pas choisi
     */
    public function legs(string $organizationId, string $code, array $points): ?array
    {
        $account = $this->accounts->for($organizationId, $code);

        if ($account === null) {
            return null;
        }

        try {
            $legs = $this->routing->route($account, $points)->legs;
        } catch (TomTomFailure $failure) {
            Log::warning('Itinéraire TomTom en échec', ['reason' => $failure->reason]);

            return [];
        }

        return in_array(null, $legs, true) ? [] : array_values(array_filter($legs));
    }

    /**
     * @param  list<array{0: float, 1: float}>  $points
     * @return list<array{0: float, 1: float}>|null
     */
    public function trace(string $organizationId, string $code, array $points): ?array
    {
        $account = $this->accounts->for($organizationId, $code);

        if ($account === null) {
            return null;
        }

        try {
            return $this->routing->route($account, $points)->geometry;
        } catch (TomTomFailure $failure) {
            Log::warning('Tracé TomTom en échec', ['reason' => $failure->reason]);

            return [];
        }
    }

    /**
     * Situe l'adresse : `null` si TomTom n'est pas choisi, sinon vrai quand un point fiable est écrit.
     *
     * Écrire le point, c'est conserver un Résultat : sans droit `geocodes`, TomTom ne situe pas
     * l'adresse et le géocodeur historique répond ({@see TomTomStorageRights}).
     */
    public function locate(Address $address, string $organizationId, string $code): ?bool
    {
        $account = TomTomStorageRights::allows(TomTomStorageRights::GEOCODES) ? $this->accounts->for($organizationId, $code) : null;

        if ($account === null) {
            return null;
        }

        try {
            $match = $this->geocoder->match($account, $address);
        } catch (TomTomFailure $failure) {
            Log::warning('Géocodage TomTom en échec', ['reason' => $failure->reason]);

            return false;
        }

        if ($match === null || ! $match->usable()) {
            return false;
        }

        $address->forceFill(['latitude' => $match->latitude, 'longitude' => $match->longitude])->save();

        return true;
    }
}
