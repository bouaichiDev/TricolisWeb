<?php

declare(strict_types=1);

namespace App\Modules\Collections\Services;

use App\Modules\Collections\Models\CollectionDeclaration;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Query\Builder as QueryBuilder;
use Illuminate\Support\Collection;

/**
 * « Doublon possible » : une autre déclaration non refusée du même encaissement, même montant, même moyen, même
 * référence (ou toutes deux sans), à moins de `collections.duplicate_window_minutes`. Un signal pour le back-office,
 * jamais une fusion : deux encaissements identiques coup sur coup peuvent être réels, c'est de l'argent.
 */
final class PossibleDuplicates
{
    public static function windowMinutes(): int
    {
        return max(0, (int) config('collections.duplicate_window_minutes', 10));
    }

    /**
     * @param  Collection<int, CollectionDeclaration>  $declarations  celles d'un même encaissement
     * @return array<string, true> identifiants signalés
     */
    public static function among(Collection $declarations): array
    {
        $rejected = (string) config('collections.declaration_statuses.rejected');
        $seconds = self::windowMinutes() * 60;
        $live = $declarations->filter(static fn (CollectionDeclaration $declaration): bool => $declaration->status !== $rejected)->values();
        $flagged = [];

        foreach ($live as $i => $one) {
            foreach ($live->slice($i + 1) as $other) {
                if ((string) $one->amount === (string) $other->amount && $one->method === $other->method
                    && $one->reference === $other->reference && abs($one->declared_at->diffInSeconds($other->declared_at)) <= $seconds) {
                    $flagged[$one->id] = true;
                    $flagged[$other->id] = true;
                }
            }
        }

        return $flagged;
    }

    /**
     * Restreint des déclarations (alias `collection_declarations`) à celles qu'un doublon possible accompagne.
     *
     * @param  Builder<CollectionDeclaration>  $query
     */
    public static function whereFlagged(Builder $query): void
    {
        $rejected = (string) config('collections.declaration_statuses.rejected');
        $seconds = self::windowMinutes() * 60;

        $query->where('collection_declarations.status', '!=', $rejected)->whereExists(static fn (QueryBuilder $twin) => $twin
            ->from('collection_declarations as twin')
            ->whereColumn('twin.order_service_collection_id', 'collection_declarations.order_service_collection_id')
            ->whereColumn('twin.id', '!=', 'collection_declarations.id')->where('twin.status', '!=', $rejected)
            ->whereColumn('twin.amount', 'collection_declarations.amount')->whereColumn('twin.method', 'collection_declarations.method')
            ->whereRaw('twin.reference <=> collection_declarations.reference')
            ->whereRaw('ABS(TIMESTAMPDIFF(SECOND, twin.declared_at, collection_declarations.declared_at)) <= ?', [$seconds]));
    }
}
