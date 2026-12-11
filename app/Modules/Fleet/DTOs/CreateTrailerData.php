<?php

declare(strict_types=1);

namespace App\Modules\Fleet\DTOs;

/**
 * Données de création d'une remorque.
 */
final readonly class CreateTrailerData
{
    public function __construct(
        public ?string $providerId,
        public string $trailerTypeId,
        public string $code,
        public string $registrationNumber,
        public string $couplingType,
        public string $payloadCapacity,
        public string $volumeCapacity,
        public int $palletCapacity,
        public string $status,
        public ?string $floorLengthM = null,
        public ?string $lengthM = null,
        public ?string $widthM = null,
        public ?string $heightM = null,
        public ?int $grossWeightKg = null,
        public ?string $startDepotId = null,
        public ?string $endDepotId = null,
    ) {}

    /**
     * @param  array<string, mixed>  $validated
     */
    public static function fromValidated(array $validated): self
    {
        return new self(
            providerId: $validated['providerId'] ?? null,
            trailerTypeId: $validated['trailerTypeId'],
            code: $validated['code'],
            registrationNumber: $validated['registrationNumber'],
            couplingType: $validated['couplingType'],
            payloadCapacity: (string) $validated['payloadCapacity'],
            volumeCapacity: (string) $validated['volumeCapacity'],
            palletCapacity: (int) $validated['palletCapacity'],
            status: $validated['status'],
            floorLengthM: isset($validated['floorLengthM']) ? (string) $validated['floorLengthM'] : null,
            lengthM: isset($validated['lengthM']) ? (string) $validated['lengthM'] : null,
            widthM: isset($validated['widthM']) ? (string) $validated['widthM'] : null,
            heightM: isset($validated['heightM']) ? (string) $validated['heightM'] : null,
            grossWeightKg: isset($validated['grossWeightKg']) ? (int) $validated['grossWeightKg'] : null,
            startDepotId: $validated['startDepotId'] ?? null,
            endDepotId: $validated['endDepotId'] ?? null,
        );
    }

    /**
     * @return array<string, mixed>
     */
    public function toAttributes(string $organizationId): array
    {
        return [
            'organization_id' => $organizationId,
            'provider_id' => $this->providerId,
            'trailer_type_id' => $this->trailerTypeId,
            'code' => $this->code,
            'registration_number' => $this->registrationNumber,
            'coupling_type' => $this->couplingType,
            'payload_capacity' => $this->payloadCapacity,
            'volume_capacity' => $this->volumeCapacity,
            'pallet_capacity' => $this->palletCapacity,
            'status' => $this->status,
            'floor_length_m' => $this->floorLengthM,
            'length_m' => $this->lengthM,
            'width_m' => $this->widthM,
            'height_m' => $this->heightM,
            'gross_weight_kg' => $this->grossWeightKg,
            'start_depot_id' => $this->startDepotId,
            'end_depot_id' => $this->endDepotId,
        ];
    }
}
