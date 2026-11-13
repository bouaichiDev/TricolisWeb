<?php

declare(strict_types=1);

namespace App\Modules\Collections\Queries;

use App\Modules\Audit\Models\AuditLog;
use App\Modules\Collections\Models\OrderServiceCollection;
use App\Shared\Database\MorphMap;
use Illuminate\Database\Eloquent\Builder;

/**
 * L'histoire d'un encaissement, lue dans l'audit : l'attendu posé puis corrigé, chaque déclaration, son justificatif, sa
 * validation ou son refus, avec ancienne et nouvelle valeur. Du plus ancien au plus récent ; rien n'est stocké à part.
 */
final readonly class CollectionHistory
{
    /**
     * @return list<array<string, mixed>>
     */
    public function of(OrderServiceCollection $collection): array
    {
        $declarations = $collection->declarations()->pluck('id')->all();

        return AuditLog::where('organization_id', $collection->organization_id)
            ->where(static fn (Builder $where) => $where
                ->where(static fn (Builder $own) => $own->where('entity_type', MorphMap::ORDER_SERVICE_COLLECTION)->where('entity_id', $collection->id))
                ->orWhere(static fn (Builder $theirs) => $theirs->where('entity_type', MorphMap::COLLECTION_DECLARATION)->whereIn('entity_id', $declarations)))
            ->with('user:id,first_name,last_name')->orderBy('created_at')->orderBy('id')->get()
            ->map(static fn (AuditLog $entry): array => [
                'id' => $entry->id, 'action' => $entry->action, 'entityType' => $entry->entity_type, 'entityId' => $entry->entity_id,
                'userId' => $entry->user_id, 'userName' => $entry->user?->fullName(), 'oldValues' => $entry->old_values, 'newValues' => $entry->new_values,
                'createdAt' => $entry->created_at?->toIso8601String(),
            ])->values()->all();
    }
}
