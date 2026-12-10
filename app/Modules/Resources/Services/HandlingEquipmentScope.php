<?php

declare(strict_types=1);

namespace App\Modules\Resources\Services;

use App\Modules\Agencies\Models\Depot;
use App\Modules\Types\Models\TypeItem;
use Illuminate\Validation\ValidationException;

/**
 * Les références d'un engin (type, dépôt) restent dans l'organisation active :
 * un identifiant du client n'est jamais cru sur parole.
 */
final class HandlingEquipmentScope
{
    public function type(string $typeId, string $organizationId): void
    {
        $exists = TypeItem::where('organization_id', $organizationId)
            ->whereKey($typeId)
            ->whereHas('type', fn ($query) => $query->where('code', 'handling_equipment'))
            ->exists();

        if (! $exists) {
            $this->fail('handlingTypeId', 'Ce type d’engin n’appartient pas à l’organisation active.');
        }
    }

    public function depot(string $depotId, string $organizationId): void
    {
        $exists = Depot::whereKey($depotId)
            ->whereHas('agency', fn ($query) => $query->where('organization_id', $organizationId))
            ->exists();

        if (! $exists) {
            $this->fail('depotId', 'Ce dépôt n’appartient pas à l’organisation active.');
        }
    }

    private function fail(string $field, string $message): never
    {
        throw ValidationException::withMessages([$field => [$message]]);
    }
}
