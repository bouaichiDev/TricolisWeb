<?php

declare(strict_types=1);

namespace Database\Seeders;

use Illuminate\Database\Seeder;

/**
 * Referential data required by a production installation.
 *
 * Development accounts, demo organizations and sample business data are
 * intentionally excluded.
 */
class ProductionSeeder extends Seeder
{
    public function run(): void
    {
        $this->call([
            PermissionSeeder::class,
            StatusSeeder::class,
            StatusTransitionSeeder::class,
            // Sans ces deux référentiels, l’application mobile ne peut ni réceptionner ni préparer.
            ReceptionStatusSeeder::class,
            PreparationStatusSeeder::class,
            // Après `StatusSeeder` : le cycle de vie relie des codes existants. N’ajoute que ce qui manque.
            ServiceLifecycleSeeder::class,
            // Sans statut par défaut, une réclamation du chauffeur est refusée.
            ClaimStatusSeeder::class,
            // Sans ces codes, aucune déclaration d’encaissement du chauffeur ne se valide.
            CollectionStatusSeeder::class,
            // Le cycle de vie des anomalies de colis lit ce référentiel : sans lui, aucun geste ne passe.
            PackageAnomalyStatusSeeder::class,
            PricingVariableSeeder::class,
            RoleSeeder::class,
            // Apres RoleSeeder : les roles du portail client s'accrochent aux
            // organisations, et restent hors du role `admin` interne.
            CustomerPortalSeeder::class,
            PasswordResetTemplateSeeder::class,
        ]);
    }
}
