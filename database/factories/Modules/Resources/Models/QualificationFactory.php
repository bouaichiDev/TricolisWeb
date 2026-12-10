<?php

namespace Database\Factories\Modules\Resources\Models;

use App\Modules\Organizations\Models\Organization;
use App\Modules\Resources\Models\Qualification;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<Qualification>
 */
class QualificationFactory extends Factory
{
    public function modelName(): string
    {
        return Qualification::class;
    }

    /** Par défaut : une compétence de personne, sans niveau ni unité. */
    public function definition(): array
    {
        return [
            'organization_id' => Organization::factory(),
            'code' => fake()->unique()->bothify('qual_####'),
            'name' => fake()->words(2, true),
            'kind' => 'skill',
            'target' => 'person',
            'max_level' => null,
            'value_unit_id' => null,
            'is_system' => false,
            'status' => 'active',
        ];
    }

    public function forOrganization(Organization $organization): static
    {
        return $this->state(fn (): array => ['organization_id' => $organization->id]);
    }

    /** Un équipement s'attribue à un moyen de transport. */
    public function equipment(): static
    {
        return $this->state(fn (): array => ['kind' => 'equipment', 'target' => 'transport']);
    }
}
