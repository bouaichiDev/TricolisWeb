<?php

namespace Tests\Support;

use App\Modules\Organizations\Models\Organization;
use App\Modules\Types\Models\Type;
use App\Modules\Types\Models\TypeItem;

/** Aides des tests d'indisponibilités : motifs du référentiel et corps de requête. */
final class UnavailabilityFixtures
{
    /** Valeur (`leave`, `sick`, `maintenance`, `breakdown`) du motif d'une organisation. */
    public static function reason(Organization $organization, string $code = 'breakdown'): TypeItem
    {
        $type = Type::where('organization_id', $organization->id)->where('code', 'unavailability_reason')->firstOrFail();

        return TypeItem::where('type_id', $type->id)->where('code', $code)->firstOrFail();
    }

    /** @return array<string, mixed> */
    public static function body(Organization $organization, string $from, string $to, array $extra = []): array
    {
        return ['startsAt' => $from, 'endsAt' => $to, 'reasonId' => self::reason($organization)->id, ...$extra];
    }
}
