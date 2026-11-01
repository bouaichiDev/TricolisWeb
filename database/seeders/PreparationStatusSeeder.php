<?php

declare(strict_types=1);

namespace Database\Seeders;

use App\Modules\Statuses\Models\Status;
use App\Shared\Database\MorphMap;
use Illuminate\Database\Seeder;

/**
 * États de préparation d'un colis pour un service planifié (application du
 * dépôt), portés par `order_service_packages.status`. `pending` est la valeur
 * par défaut de la colonne ; les trois autres sont les issues prévues par la
 * spécification mobile, puis « chargé » (le chauffeur a pris le colis dans
 * son camion : transfert de responsabilité), puis livré, refusé ou non livré.
 * Manquant, endommagé, refusé et non livré exigent un commentaire
 * (`requires_reason`), réglable à l'écran des statuts. Au retour de tournée :
 * « déchargé » (scanné par le chauffeur, à confirmer par le dépôt) puis
 * « retourné au dépôt » (confirmé) — données, pas schéma (`mobile.returns`).
 *
 * Comme `StatusSeeder` : une ligne existante n'est jamais réécrite. Le numéro
 * d'un code ajouté suit son rang, sauf s'il est déjà pris dans la source
 * (statut créé à l'écran) : il prend alors le suivant libre.
 */
class PreparationStatusSeeder extends Seeder
{
    /** @var array<string, array{0: string, 1: bool}> code => [libellé, motif exigé] */
    private const array CODES = [
        'pending' => ['À préparer', false],
        'prepared' => ['Prêt', false],
        'missing' => ['Manquant', true],
        'damaged' => ['Endommagé', true],
        'loaded' => ['Chargé', false],
        // Issues de la livraison, colis par colis.
        'delivered' => ['Livré', false],
        'refused' => ['Refusé', true],
        'not_delivered' => ['Non livré', true],
        // Retour au dépôt : scan de déchargement, puis confirmation physique.
        'unloaded' => ['Déchargé, à confirmer', false],
        'returned' => ['Retourné au dépôt', false],
    ];

    public function run(): void
    {
        $rank = 0;

        foreach (self::CODES as $code => [$label, $requiresReason]) {
            $rank++;
            $existing = Status::where('source', MorphMap::ORDER_SERVICE_PACKAGE)->where('code', $code)->exists();
            if (! $existing) {
                Status::create([
                    'source' => MorphMap::ORDER_SERVICE_PACKAGE, 'code' => $code, 'status' => $this->number($rank),
                    'label' => $label, 'position' => $rank * 10, 'requires_reason' => $requiresReason,
                ]);
            }
        }
    }

    /** Le rang, ou le premier numéro libre après le plus grand de la source (`statuses_source_status_unique`). */
    private function number(int $rank): int
    {
        $taken = Status::where('source', MorphMap::ORDER_SERVICE_PACKAGE);

        return (clone $taken)->where('status', $rank)->exists() ? (int) $taken->max('status') + 1 : $rank;
    }
}
