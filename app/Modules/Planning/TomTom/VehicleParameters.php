<?php

declare(strict_types=1);

namespace App\Modules\Planning\TomTom;

use App\Modules\Fleet\Models\Vehicle;

/**
 * Dimensions et poids du véhicule pour TomTom, **quand le modèle les porte**.
 *
 * `vehicles` n'a aujourd'hui ni longueur, ni largeur, ni hauteur, ni poids total :
 * `payload_capacity` est une charge utile, pas le `vehicleWeight` attendu ([CR]).
 * Rien n'est donc envoyé, sauf si l'une des colonnes ci-dessous apparaît un jour.
 * Aucune valeur n'est devinée.
 */
final class VehicleParameters
{
    /** Paramètre TomTom => colonnes candidates, la première renseignée l'emporte. */
    private const array COLUMNS = [
        'vehicleWeight' => ['gross_weight_kg', 'gross_weight', 'weight_kg'],
        'vehicleAxleWeight' => ['axle_weight_kg', 'axle_weight'],
        'vehicleLength' => ['length_m', 'length'],
        'vehicleWidth' => ['width_m', 'width'],
        'vehicleHeight' => ['height_m', 'height'],
    ];

    /** @return array<string, string> */
    public static function for(?Vehicle $vehicle): array
    {
        if ($vehicle === null) {
            return [];
        }

        $attributes = $vehicle->getAttributes();
        $parameters = [];

        foreach (self::COLUMNS as $parameter => $columns) {
            foreach ($columns as $column) {
                $value = $attributes[$column] ?? null;

                if (is_numeric($value) && (float) $value > 0) {
                    $parameters[$parameter] = $parameter === 'vehicleWeight' || $parameter === 'vehicleAxleWeight'
                        ? (string) (int) round((float) $value)
                        : number_format((float) $value, 2, '.', '');

                    break;
                }
            }
        }

        return $parameters;
    }
}
