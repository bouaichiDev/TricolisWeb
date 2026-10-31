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
 * (`requires_reason`), réglable à l'écran des statuts.
 *
 * Comme `StatusSeeder` : une ligne existante n'est jamais réécrite.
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
    ];

    public function run(): void
    {
        $rank = 0;

        foreach (self::CODES as $code => [$label, $requiresReason]) {
            $rank++;
            Status::firstOrCreate(
                ['source' => MorphMap::ORDER_SERVICE_PACKAGE, 'code' => $code],
                ['status' => $rank, 'label' => $label, 'position' => $rank * 10, 'requires_reason' => $requiresReason],
            );
        }
    }
}
