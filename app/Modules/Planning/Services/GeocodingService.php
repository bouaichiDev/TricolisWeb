<?php

declare(strict_types=1);

namespace App\Modules\Planning\Services;

use App\Modules\Addresses\Models\Address;
use App\Modules\Integrations\Models\OrganizationApiConfiguration;
use App\Modules\Planning\TomTom\TomTomProvider;
use Illuminate\Support\Facades\Log;

/**
 * Donne ses coordonnées à une adresse qui n'en a pas.
 *
 * **L'adresse existante est mise à jour, jamais dupliquée.** Une seconde ligne
 * pour les mêmes murs ferait diverger ce que deux écrans affichent.
 *
 * **L'appel se décrit dans la table, pas ici.** L'URL, le chemin et le nom du
 * paramètre viennent d'`organization_api_configurations`, comme pour la
 * télématique. Le projet n'a pas de table `configs` ; en créer une donnerait
 * deux référentiels d'API externes à tenir.
 *
 * ```json
 * {
 *   "path": "/TRC_GPS_API_V2/api/values/getLocation",
 *   "queryKey": "adress"
 * }
 * ```
 *
 * Le service historique lui-même : {@see TrcGpsGeocoder} (`adress` y est l'orthographe du service).
 * TomTom (`{"provider": "tomtom"}`, ou clé serveur) : {@see TomTomProvider::locate()}.
 */
final readonly class GeocodingService
{
    public function __construct(private TomTomProvider $tomtom, private TrcGpsGeocoder $trc) {}

    /** Code de la configuration qui géocode. */
    public const string CONFIGURATION_CODE = 'gps_geocoding';

    /**
     * Complète les coordonnées d'une adresse, et rend vrai si elle en a.
     *
     * Une adresse déjà située n'est pas redemandée : le service est payant en
     * temps comme en quota, et des murs ne se déplacent pas.
     *
     * `$force` sert au cas inverse : quand l'adresse **a changé**, les anciennes
     * coordonnées désignent d'autres murs. Elles sont alors effacées d'abord,
     * pour qu'un échec du service laisse l'adresse sans point plutôt qu'avec un
     * point faux — même raison qui fait refuser le 0,0.
     */
    public function locate(Address $address, string $organizationId, bool $force = false): bool
    {
        if ($force) {
            $address->forceFill(['latitude' => null, 'longitude' => null])->save();
        }

        if ($address->latitude !== null && $address->longitude !== null) {
            return true;
        }

        if (($tomtom = $this->tomtom->locate($address, $organizationId, self::CONFIGURATION_CODE)) !== null) {
            return $tomtom;
        }

        $configuration = $this->configurationFor($organizationId);

        if ($configuration === null) {
            Log::warning('Géocodage sans configuration', ['organization' => $organizationId]);

            return false;
        }

        $query = $this->describe($address);

        if ($query === '') {
            // Une adresse vide ne se geocode pas : envoyer une chaine vide
            // rendrait un point au hasard, pire qu'un refus.
            return false;
        }

        $coordinates = $this->trc->ask($configuration, $query);

        if ($coordinates === null) {
            return false;
        }

        [$latitude, $longitude] = $coordinates;

        $address->forceFill(['latitude' => $latitude, 'longitude' => $longitude])->save();

        return true;
    }

    /**
     * Adresse écrite en une ligne, à partir des champs renseignés.
     *
     * `name` n'y entre pas : « Entrepôt nord » ne situe rien, et l'envoyer
     * ferait dériver le résultat vers un homonyme.
     */
    public function describe(Address $address): string
    {
        $parts = [
            trim(($address->address_number ?? '').' '.($address->route ?? '')),
            $address->address_line_1,
            $address->address_line_2,
            trim(($address->postal_code ?? '').' '.($address->city ?? '')),
            $address->country,
        ];

        // Les lignes non renseignees valent null en base : `trim(null)` est
        // deprecie depuis PHP 8.4, et le cast doit preceder le nettoyage.
        $kept = array_filter(
            array_map(static fn (?string $part): string => trim($part ?? ''), $parts),
            static fn (string $part): bool => $part !== '',
        );

        return implode(', ', $kept);
    }

    public function configurationFor(string $organizationId): ?OrganizationApiConfiguration
    {
        return OrganizationApiConfiguration::where('organization_id', $organizationId)
            ->where('code', self::CONFIGURATION_CODE)
            ->where('is_active', true)
            ->first();
    }

    /**
     * L'URL appelée et le nom du paramètre qui porte l'adresse ({@see TrcGpsGeocoder::endpoint()}).
     *
     * @return array{0: string, 1: string}
     */
    public function endpoint(OrganizationApiConfiguration $configuration): array
    {
        return $this->trc->endpoint($configuration);
    }

    /**
     * Lit la réponse XML du géocodeur historique ({@see TrcGpsGeocoder::parse()}).
     *
     * @return array{0: float, 1: float}|null
     */
    public function parse(string $body): ?array
    {
        return $this->trc->parse($body);
    }
}
