<?php

namespace Database\Factories\Modules\Resources\Models;

use App\Modules\Organizations\Models\Organization;
use App\Modules\Resources\Models\HandlingEquipment;
use App\Modules\Types\Models\TypeItem;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<HandlingEquipment>
 */
class HandlingEquipmentFactory extends Factory
{
    public function modelName(): string
    {
        return HandlingEquipment::class;
    }

    /** Un transpalette : léger, sans dépôt, de type pris dans l'organisation. */
    public function definition(): array
    {
        return [
            'organization_id' => Organization::factory(),
            'depot_id' => null,
            'handling_type_id' => fn (array $attributes): string => TypeItem::factory()
                ->state(['organization_id' => $attributes['organization_id']])
                ->ofSystemType('handling_equipment')->create()->id,
            'code' => fake()->unique()->bothify('ENG-####'),
            'name' => 'Transpalette',
            'serial_number' => null,
            'weight_kg' => 85,
            'occupied_volume_m3' => '0.5000',
            'occupied_floor_m' => '1.20',
            'status' => 'active',
        ];
    }

    public function forOrganization(Organization $organization): static
    {
        return $this->state(fn (): array => ['organization_id' => $organization->id]);
    }
}
