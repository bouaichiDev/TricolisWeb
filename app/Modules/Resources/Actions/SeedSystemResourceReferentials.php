<?php

declare(strict_types=1);

namespace App\Modules\Resources\Actions;

use App\Modules\Resources\Models\MeasurementUnit;
use App\Modules\Resources\Support\SystemUnits;

/**
 * Dote une organisation des unités de mesure système.
 *
 * Rejouable : `firstOrCreate` sur (organisation, code) ne touche jamais une
 * unité existante.
 */
final readonly class SeedSystemResourceReferentials
{
    public function execute(string $organizationId): void
    {
        foreach (SystemUnits::DEFINITIONS as $code => [$name, $symbol, $dimension]) {
            MeasurementUnit::firstOrCreate(
                ['organization_id' => $organizationId, 'code' => $code],
                ['name' => $name, 'symbol' => $symbol, 'dimension' => $dimension, 'is_system' => true, 'status' => 'active'],
            );
        }
    }
}
