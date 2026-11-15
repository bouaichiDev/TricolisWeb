<?php

declare(strict_types=1);

/*
|--------------------------------------------------------------------------
| Dépôt : palettes et tableau de bord (docs/depot/palettes-emplacements-dashboard.md)
|--------------------------------------------------------------------------
*/

return [
    'pallets' => [
        // Plafonds d'une palette ; vides : aucun contrôle (aucune limite n'est inventée). Dépassés : la palette est signalée.
        'max_weight_kg' => env('DEPOT_PALLET_MAX_WEIGHT_KG'),
        'max_volume_m3' => env('DEPOT_PALLET_MAX_VOLUME_M3'),
    ],
    'dashboard' => [
        // Durée de vie du calcul côté serveur, par dépôt et période : ouvrir l'accueil ne refait pas l'agrégat.
        'cache_seconds' => (int) env('DEPOT_DASHBOARD_CACHE_SECONDS', 60),
        // Une tournée qui part dans moins de tant d'heures avec des colis non prêts est une action prioritaire.
        'departure_alert_hours' => (int) env('DEPOT_DASHBOARD_DEPARTURE_ALERT_HOURS', 3),
        // Codes de préparation (référentiel `order_service_package`) comptés « manquants ».
        'missing_statuses' => ['missing'],
    ],
];
