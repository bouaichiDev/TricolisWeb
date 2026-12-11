<?php

declare(strict_types=1);

namespace App\Modules\Tours\Services;

use App\Modules\Fleet\Models\Trailer;
use App\Modules\Fleet\Models\Vehicle;
use App\Modules\Tours\Models\Tour;
use Illuminate\Validation\ValidationException;

/**
 * Règle d'attelage : une remorque n'est tractée que par un véhicule de même type d'attelage (non nul).
 *
 * Jugée à l'attelage (`AttachTrailerToTour`) et à chaque changement de véhicule d'une tournée attelée
 * (`UpdateTourAction`, donc aussi le portail fournisseur). À appeler sous le verrou de la tournée, qui fige
 * ses remorques : un attelage concurrent la verrouille aussi.
 */
final readonly class TrailerCoupling
{
    public const string INCOMPATIBLE = 'Cette remorque ne peut pas être tractée par ce véhicule.';

    public const string NO_VEHICLE = 'Dételez d’abord les remorques : une tournée sans véhicule ne peut pas les tracter.';

    public function compatible(?Vehicle $vehicle, Trailer $trailer): bool
    {
        return $vehicle !== null && $vehicle->coupling_type !== null && $vehicle->coupling_type === $trailer->coupling_type;
    }

    /**
     * Le véhicule change (ou est retiré) : les remorques attelées doivent suivre. 422 sur `$field` sinon.
     *
     * @param  array<string, mixed>  $attributes  colonnes SQL
     */
    public function assertVehicleChange(Tour $tour, array $attributes, string $field = 'vehicleId'): void
    {
        if (! array_key_exists('vehicle_id', $attributes) || $attributes['vehicle_id'] === $tour->vehicle_id) {
            return;
        }

        $trailers = $tour->trailers()->get();

        if ($trailers->isEmpty()) {
            return;
        }

        $vehicleId = $attributes['vehicle_id'];

        if ($vehicleId === null) {
            throw ValidationException::withMessages([$field => [self::NO_VEHICLE]]);
        }

        $vehicle = Vehicle::inOrganization($tour->organization_id)->find($vehicleId);

        foreach ($trailers as $trailer) {
            if (! $this->compatible($vehicle, $trailer)) {
                throw ValidationException::withMessages([$field => [self::INCOMPATIBLE]]);
            }
        }
    }
}
