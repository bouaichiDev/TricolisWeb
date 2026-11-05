<?php

declare(strict_types=1);

namespace Database\Seeders;

use App\Modules\Statuses\Models\Status;
use App\Modules\Statuses\Models\StatusTransition;
use App\Shared\Database\MorphMap;
use Illuminate\Database\Seeder;

/**
 * Les référentiels des encaissements (`config/collections.php`) : un encaissement attendu « à encaisser » ou « réglé »
 * (posé par le serveur d'après les montants), une déclaration du chauffeur « déclarée », puis « validée » ou « refusée »
 * (motif exigé) au back-office. Sans eux, rien ne se valide.
 *
 * Comme `PreparationStatusSeeder` : n'ajoute que ce qui manque, ne réécrit jamais un statut ni une transition existants.
 */
class CollectionStatusSeeder extends Seeder
{
    /** @var array<string, array<string, array{0: string, 1: bool}>> source => code => [libellé, motif exigé] ; le premier est le défaut */
    private const array CODES = [
        MorphMap::ORDER_SERVICE_COLLECTION => ['pending' => ['À encaisser', false], 'settled' => ['Réglé', false]],
        MorphMap::COLLECTION_DECLARATION => ['declared' => ['Déclaré, à valider', false], 'validated' => ['Validé', false], 'rejected' => ['Refusé', true]],
    ];

    /** @var array<string, list<array{0: string, 1: string, 2: bool}>> source => [de, vers, geste manuel] */
    private const array TRANSITIONS = [
        MorphMap::ORDER_SERVICE_COLLECTION => [['pending', 'settled', false], ['settled', 'pending', false]],
        MorphMap::COLLECTION_DECLARATION => [['declared', 'validated', true], ['declared', 'rejected', true]],
    ];

    public function run(): void
    {
        foreach (self::CODES as $source => $codes) {
            $empty = ! Status::where('source', $source)->exists();
            $rank = 0;
            foreach ($codes as $code => [$label, $requiresReason]) {
                $rank++;
                if (! Status::where('source', $source)->where('code', $code)->exists()) {
                    Status::create([
                        'source' => $source, 'code' => $code, 'status' => $this->number($source, $rank), 'label' => $label, 'position' => $rank * 10,
                        'requires_reason' => $requiresReason, 'active' => true, 'is_default' => $empty && $rank === 1,
                    ]);
                }
            }
            $ids = Status::where('source', $source)->pluck('id', 'code');
            foreach (self::TRANSITIONS[$source] as [$from, $to, $manual]) {
                StatusTransition::firstOrCreate(['from_status_id' => $ids[$from], 'to_status_id' => $ids[$to]], ['is_manual' => $manual]);
            }
        }
    }

    /** Le rang, ou le premier numéro libre après le plus grand de la source (`statuses_source_status_unique`). */
    private function number(string $source, int $rank): int
    {
        $taken = Status::where('source', $source);

        return (clone $taken)->where('status', $rank)->exists() ? (int) $taken->max('status') + 1 : $rank;
    }
}
