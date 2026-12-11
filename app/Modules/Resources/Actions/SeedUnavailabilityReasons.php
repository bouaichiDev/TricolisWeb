<?php

declare(strict_types=1);

namespace App\Modules\Resources\Actions;

use App\Modules\Types\Actions\SeedSystemTypes;
use App\Modules\Types\Models\Type;
use App\Modules\Types\Models\TypeItem;

/**
 * Dote une organisation des quatre motifs d'indisponibilité.
 *
 * Rejouable : `firstOrCreate` ne renomme jamais une valeur déjà présente.
 */
final readonly class SeedUnavailabilityReasons
{
    /** Code => libellé. */
    public const array REASONS = ['leave' => 'Congé', 'sick' => 'Maladie', 'maintenance' => 'Entretien', 'breakdown' => 'Panne'];

    public function __construct(private SeedSystemTypes $types) {}

    public function execute(string $organizationId): void
    {
        $this->types->execute($organizationId);
        $type = Type::where('organization_id', $organizationId)->where('code', 'unavailability_reason')->firstOrFail();

        $position = 0;
        foreach (self::REASONS as $code => $name) {
            TypeItem::firstOrCreate(
                ['organization_id' => $organizationId, 'type_id' => $type->id, 'code' => $code],
                ['name' => $name, 'status' => 'active', 'position' => $position++],
            );
        }
    }
}
