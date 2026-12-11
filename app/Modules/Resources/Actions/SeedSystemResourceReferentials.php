<?php

declare(strict_types=1);

namespace App\Modules\Resources\Actions;

use App\Modules\Resources\Enums\QualificationKind;
use App\Modules\Resources\Enums\QualificationTarget;
use App\Modules\Resources\Models\MeasurementUnit;
use App\Modules\Resources\Models\Qualification;
use App\Modules\Resources\Support\SystemQualifications;
use App\Modules\Resources\Support\SystemUnits;

/**
 * Dote une organisation des unités de mesure et des aptitudes système.
 *
 * Rejouable : `firstOrCreate` sur (organisation, code) ne touche jamais une
 * ligne existante.
 */
final readonly class SeedSystemResourceReferentials
{
    public function execute(string $organizationId): void
    {
        $this->seedUnits($organizationId);
        $this->seedQualifications($organizationId);
    }

    public function seedUnits(string $organizationId): void
    {
        foreach (SystemUnits::DEFINITIONS as $code => [$name, $symbol, $dimension]) {
            MeasurementUnit::firstOrCreate(
                ['organization_id' => $organizationId, 'code' => $code],
                ['name' => $name, 'symbol' => $symbol, 'dimension' => $dimension, 'is_system' => true, 'status' => 'active'],
            );
        }
    }

    private function seedQualifications(string $organizationId): void
    {
        $kg = MeasurementUnit::where('organization_id', $organizationId)->where('code', SystemQualifications::TAIL_LIFT_UNIT)->firstOrFail();

        $this->firstOrCreate($organizationId, SystemQualifications::TAIL_LIFT, SystemQualifications::TAIL_LIFT_NAME, QualificationKind::Equipment, QualificationTarget::Transport, $kg->id);

        foreach (SystemQualifications::LICENSES as $code => $name) {
            $this->firstOrCreate($organizationId, $code, $name, QualificationKind::Skill, QualificationTarget::Person, null);
        }
    }

    private function firstOrCreate(string $organizationId, string $code, string $name, QualificationKind $kind, QualificationTarget $target, ?string $valueUnitId): void
    {
        Qualification::firstOrCreate(
            ['organization_id' => $organizationId, 'code' => $code],
            ['name' => $name, 'kind' => $kind, 'target' => $target, 'max_level' => null, 'value_unit_id' => $valueUnitId, 'is_system' => true, 'status' => 'active'],
        );
    }
}
