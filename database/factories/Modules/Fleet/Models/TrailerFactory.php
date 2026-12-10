<?php

namespace Database\Factories\Modules\Fleet\Models;

use App\Modules\Fleet\Models\Trailer;
use App\Modules\Organizations\Models\Organization;
use App\Modules\Providers\Models\Provider;
use App\Modules\Types\Models\TypeItem;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<Trailer>
 */
class TrailerFactory extends Factory
{
    public function modelName(): string
    {
        return Trailer::class;
    }

    /** L'organisation vient en premier ; le type s'y accroche, sans fournisseur. */
    public function definition(): array
    {
        return [
            'organization_id' => Organization::factory(),
            'provider_id' => null,
            'trailer_type_id' => fn (array $attributes): string => TypeItem::factory()
                ->state(['organization_id' => $attributes['organization_id']])
                ->ofSystemType('trailer')->create()->id,
            'code' => fake()->unique()->bothify('REM-####'),
            'registration_number' => fake()->unique()->bothify('RM-?????-##'),
            'coupling_type' => 'fifth_wheel',
            'payload_capacity' => fake()->randomFloat(3, 5000, 28000),
            'volume_capacity' => fake()->randomFloat(4, 20, 100),
            'pallet_capacity' => fake()->numberBetween(10, 36),
            'status' => 'active',
        ];
    }

    public function forOrganization(Organization $organization): static
    {
        return $this->state(fn (): array => ['organization_id' => $organization->id]);
    }

    public function forProvider(Provider $provider): static
    {
        return $this->state(fn (): array => [
            'organization_id' => $provider->organization_id,
            'provider_id' => $provider->id,
        ]);
    }

    public function ofType(TypeItem $type): static
    {
        return $this->state(fn (): array => [
            'organization_id' => $type->organization_id,
            'trailer_type_id' => $type->id,
        ]);
    }
}
