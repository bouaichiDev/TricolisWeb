<?php

namespace Database\Factories\Modules\Receptions\Models;

use App\Modules\Agencies\Models\Agency;
use App\Modules\Agencies\Models\Depot;
use App\Modules\Customers\Models\Customer;
use App\Modules\Organizations\Models\Organization;
use App\Modules\Receptions\Models\Reception;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<Reception>
 */
class ReceptionFactory extends Factory
{
    public function modelName(): string
    {
        return Reception::class;
    }

    public function definition(): array
    {
        return [
            'organization_id' => Organization::factory(),
            'customer_id' => fn (array $attributes): string => Customer::factory()->create(['organization_id' => $attributes['organization_id']])->id,
            'depot_id' => fn (array $attributes): string => Depot::factory()->forAgency(Agency::factory()->create(['organization_id' => $attributes['organization_id']]))->create()->id,
            'external_number' => (string) fake()->unique()->numberBetween(10000, 99999),
            'status' => 'expected',
        ];
    }
}
