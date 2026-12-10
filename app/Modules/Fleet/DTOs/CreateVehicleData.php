<?php

declare(strict_types=1);

namespace App\Modules\Fleet\DTOs;

/**
 * Données de création d'un véhicule.
 */
final readonly class CreateVehicleData
{
    public function __construct(
        public ?string $providerId,
        public string $vehicleTypeId,
        public string $code,
        public string $registrationNumber,
        public string $payloadCapacity,
        public string $volumeCapacity,
        public int $palletCapacity,
        public string $status,
        public ?string $licenseCategory = null,
        public ?int $grossWeightKg = null,
        public ?int $axleWeightKg = null,
        public ?string $lengthM = null,
        public ?string $widthM = null,
        public ?string $heightM = null,
        public ?string $floorLengthM = null,
        public ?string $couplingType = null,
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
            vehicleTypeId: $validated['vehicleTypeId'],
            code: $validated['code'],
            registrationNumber: $validated['registrationNumber'],
            payloadCapacity: (string) $validated['payloadCapacity'],
            volumeCapacity: (string) $validated['volumeCapacity'],
            palletCapacity: (int) $validated['palletCapacity'],
            status: $validated['status'],
            licenseCategory: $validated['licenseCategory'] ?? null,
            grossWeightKg: isset($validated['grossWeightKg']) ? (int) $validated['grossWeightKg'] : null,
            axleWeightKg: isset($validated['axleWeightKg']) ? (int) $validated['axleWeightKg'] : null,
            lengthM: isset($validated['lengthM']) ? (string) $validated['lengthM'] : null,
            widthM: isset($validated['widthM']) ? (string) $validated['widthM'] : null,
            heightM: isset($validated['heightM']) ? (string) $validated['heightM'] : null,
            floorLengthM: isset($validated['floorLengthM']) ? (string) $validated['floorLengthM'] : null,
            couplingType: $validated['couplingType'] ?? null,
            startDepotId: $validated['startDepotId'] ?? null,
            endDepotId: $validated['endDepotId'] ?? null,
        );
    }

    /**
     * @return array<string, mixed>
     */
    /**
     * @return array<string, mixed>
     */
    public function toAttributes(string $organizationId): array
    {
        return [
            'organization_id' => $organizationId,
            'provider_id' => $this->providerId,
            'vehicle_type_id' => $this->vehicleTypeId,
            'code' => $this->code,
            'registration_number' => $this->registrationNumber,
            'payload_capacity' => $this->payloadCapacity,
            'volume_capacity' => $this->volumeCapacity,
            'pallet_capacity' => $this->palletCapacity,
            'status' => $this->status,
            'license_category' => $this->licenseCategory,
            'gross_weight_kg' => $this->grossWeightKg,
            'axle_weight_kg' => $this->axleWeightKg,
            'length_m' => $this->lengthM,
            'width_m' => $this->widthM,
            'height_m' => $this->heightM,
            'floor_length_m' => $this->floorLengthM,
            'coupling_type' => $this->couplingType,
            'start_depot_id' => $this->startDepotId,
            'end_depot_id' => $this->endDepotId,
        ];
    }
}
