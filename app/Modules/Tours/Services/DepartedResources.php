<?php

declare(strict_types=1);

namespace App\Modules\Tours\Services;

use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Models\TourResourceSnapshot;
use Illuminate\Database\Eloquent\Model;

/**
 * Lecture d’une tournée partie : ses ressources telles qu’au départ.
 *
 * « Partie » = un instantané existe (`CaptureTourResources`). Sans instantané
 * (pas encore partie, ou partie avant R6), tout se lit sur les données
 * courantes, comme avant. Rien n’est jamais enregistré : les copies sont en
 * mémoire. Les instantanés se chargent en une requête (relation
 * `resourceSnapshots`, à précharger sur une liste de tournées).
 */
final class DepartedResources
{
    /** @return array<string, TourResourceSnapshot> clé « type|id », dans l’ordre des rôles ; vide : données courantes */
    public static function of(Tour $tour): array
    {
        $tour->loadMissing('resourceSnapshots');
        $rank = array_flip(TourResourceSnapshot::ROLES);

        return $tour->resourceSnapshots
            ->sortBy(static fn (TourResourceSnapshot $s): int => $rank[$s->role] ?? count($rank))
            ->keyBy(static fn (TourResourceSnapshot $s): string => $s->resourceKey())
            ->all();
    }

    /**
     * Copie en mémoire de la ressource dont les caractéristiques sont celles de
     * l’instantané (seulement les colonnes que le modèle porte déjà) ; la
     * ressource elle-même quand elle n’a pas d’instantané.
     *
     * @template TModel of Model
     *
     * @param  TModel  $resource
     * @param  array<string, TourResourceSnapshot>  $snapshots
     * @return TModel
     */
    public static function overlay(Model $resource, array $snapshots): Model
    {
        $snapshot = $snapshots[self::key($resource)] ?? null;
        if ($snapshot === null) {
            return $resource;
        }

        $raw = $resource->getAttributes();
        $values = array_filter(
            array_intersect_key((array) ($snapshot->snapshot['characteristics'] ?? []), $raw),
            static fn (mixed $value): bool => $value === null || is_scalar($value),
        );
        $copy = clone $resource;
        $copy->setRawAttributes(array_merge($raw, $values), true);

        return $copy;
    }

    /**
     * Capacités de la ressource au départ (unité => valeur à 4 décimales), ou
     * null sans instantané.
     *
     * @param  array<string, TourResourceSnapshot>  $snapshots
     * @return array<string, string>|null
     */
    public static function capacities(Model $resource, array $snapshots): ?array
    {
        $snapshot = $snapshots[self::key($resource)] ?? null;

        return $snapshot === null ? null : array_map('strval', (array) ($snapshot->snapshot['capacities'] ?? []));
    }

    private static function key(Model $resource): string
    {
        return $resource->getMorphClass().'|'.$resource->getKey();
    }
}
