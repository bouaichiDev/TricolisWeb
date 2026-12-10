<?php

declare(strict_types=1);

namespace App\Modules\Fleet\DTOs;

use App\Shared\Support\PartialAttributes;

/**
 * Modification partielle d'une remorque.
 */
final readonly class UpdateTrailerData
{
    /** @var array<string, string> */
    private const array MAPPING = [
        'provider_id' => 'providerId',
        'trailer_type_id' => 'trailerTypeId',
        'code' => 'code',
        'registration_number' => 'registrationNumber',
        'coupling_type' => 'couplingType',
        'payload_capacity' => 'payloadCapacity',
        'volume_capacity' => 'volumeCapacity',
        'pallet_capacity' => 'palletCapacity',
        'status' => 'status',
        'floor_length_m' => 'floorLengthM',
        'length_m' => 'lengthM',
        'width_m' => 'widthM',
        'height_m' => 'heightM',
        'gross_weight_kg' => 'grossWeightKg',
        'start_depot_id' => 'startDepotId',
        'end_depot_id' => 'endDepotId',
    ];

    public function __construct(public PartialAttributes $attributes) {}

    /**
     * @param  array<string, mixed>  $validated
     */
    public static function fromValidated(array $validated): self
    {
        return new self(PartialAttributes::fromValidated($validated, self::MAPPING));
    }
}
