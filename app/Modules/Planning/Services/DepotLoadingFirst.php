<?php

declare(strict_types=1);

namespace App\Modules\Planning\Services;

use App\Modules\Tours\Models\Tour;

/**
 * L'arrêt de chargement au dépôt passe en tête de tournée : on charge avant
 * de partir. Extrait de `PlanOrderServices`.
 */
final readonly class DepotLoadingFirst
{
    public function __construct(private DepotAddress $depot) {}

    /**
     * Remonte en tête l'arrêt de chargement au dépôt.
     *
     * L'arrêt existe même s'il partage l'adresse du départ : c'est lui qui
     * porte les services de chargement, et le supprimer les laisserait sans
     * attache. Les autres arrêts se décalent, leur ordre relatif conservé.
     */
    public function promote(Tour $tour): void
    {
        $depotAddressId = $this->depot->for($tour);

        if ($depotAddressId === null) {
            return;
        }

        $stops = $tour->stops()->orderBy('sequence')->get();
        $first = $stops->firstWhere('address_id', $depotAddressId);

        if ($first === null || $first->sequence === 1) {
            return;
        }

        $ordered = $stops->reject(fn ($stop): bool => $stop->id === $first->id)->values()->prepend($first);

        // Deux temps : `unique(tour_id, sequence)` refuse qu'un rang soit pris
        // deux fois, meme une fraction de transaction. Les rangs partent donc
        // au-dela du dernier avant de revenir a leur place.
        $offset = (int) $stops->max('sequence') + 1;

        foreach ($ordered as $index => $stop) {
            $stop->forceFill(['sequence' => $offset + $index])->save();
        }

        foreach ($ordered as $index => $stop) {
            $stop->forceFill(['sequence' => $index + 1])->save();
        }
    }
}
