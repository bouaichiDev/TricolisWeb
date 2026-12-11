<?php

declare(strict_types=1);

namespace App\Modules\Resources\Support;

use App\Modules\Resources\Models\ResourceUnavailability;
use App\Modules\Types\Models\Type;
use App\Modules\Types\Models\TypeItem;
use Carbon\CarbonImmutable;
use Illuminate\Validation\ValidationException;

/** Règles d'une indisponibilité : période, motif du référentiel, chevauchement. */
final class UnavailabilityRules
{
    public const string FORMAT = 'Y-m-d H:i:s';

    public static function assertPeriod(CarbonImmutable $startsAt, CarbonImmutable $endsAt): void
    {
        if ($endsAt <= $startsAt) {
            throw ValidationException::withMessages(['endsAt' => ['La fin doit être postérieure au début.']]);
        }
    }

    /** Le motif est une valeur du référentiel `unavailability_reason` de la même organisation. */
    public static function assertReason(string $reasonId, string $organizationId): void
    {
        $valid = TypeItem::where('organization_id', $organizationId)->whereKey($reasonId)
            ->whereIn('type_id', Type::where('organization_id', $organizationId)->where('code', 'unavailability_reason')->select('id'))
            ->exists();

        if (! $valid) {
            throw ValidationException::withMessages(['reasonId' => ['Ce motif d’indisponibilité n’existe pas.']]);
        }
    }

    /** Deux indisponibilités actives d'une même ressource ne se chevauchent pas ; bornes qui se touchent admises. */
    public static function assertNoOverlap(string $type, string $resourceId, CarbonImmutable $startsAt, CarbonImmutable $endsAt, ?string $ignoreId): void
    {
        $query = ResourceUnavailability::query()->where('resource_type', $type)->where('resource_id', $resourceId)
            ->whereNull('cancelled_at')
            ->where('starts_at', '<', $endsAt->utc()->format(self::FORMAT))
            ->where('ends_at', '>', $startsAt->utc()->format(self::FORMAT));

        if ($ignoreId !== null) {
            $query->whereKeyNot($ignoreId);
        }
        if ($query->exists()) {
            throw ValidationException::withMessages(['startsAt' => ['Une autre indisponibilité couvre déjà cette période.']]);
        }
    }
}
