<?php

declare(strict_types=1);

/*
|--------------------------------------------------------------------------
| Anomalies de colis : colis introuvables, endommagés, réapparus
|--------------------------------------------------------------------------
|
| Les statuts sont ceux du référentiel (`statuses`, source `package_anomaly`) ;
| leurs transitions, `status_transitions`. Ici, le rôle de chaque code dans la
| logique, pour qu'aucun code ne soit écrit en dur.
|
| Une anomalie ne sort jamais un colis du stock comptable. Seule l'approbation
| d'une demande de correction crée un mouvement (`RegularizePackageAnomaly`).
*/

return [
    'statuses' => [
        'open' => 'open',
        'investigating' => 'investigating',
        // La décision de régulariser est prise, la demande de correction attend son approbation.
        'awaiting_approval' => 'regularization_pending',
        'found' => 'found',
        'regularized' => 'regularized',
    ],
    // Libellés semés dans le référentiel, réglables ensuite à l'écran des statuts.
    'status_labels' => [
        'open' => 'Ouverte',
        'investigating' => 'En enquête',
        'awaiting_approval' => 'Régularisation en attente d’approbation',
        'found' => 'Retrouvé',
        'regularized' => 'Régularisé',
    ],
    'types' => [
        'missing' => 'Introuvable',
        'damaged' => 'Endommagé',
        // Un colis régularisé revient physiquement : le dépôt le confirme, un responsable décide.
        'reappeared' => 'Réapparu après régularisation',
    ],
    // Proposés à l'ouverture pour n'importe quel colis. « Réapparu » n'a de sens qu'après une régularisation :
    // il s'ouvre depuis la fiche d'un colis régularisé encore retenu, jamais d'emblée.
    'manual_types' => ['missing', 'damaged'],
    // Non résolue, l'anomalie sort le colis de la vue opérationnelle du dépôt. Un colis endommagé
    // reste physiquement au dépôt : il y reste affiché.
    'holds_stock_types' => ['missing', 'reappeared'],
    // Non résolue, l'anomalie refuse de remettre le colis en circulation (préparation, chargement).
    // « Endommagé » n'y est pas : le dépôt n'est pas bloqué, le colis abîmé repart si besoin, et le
    // responsable le voit dans la liste. L'y ajouter retient tout colis abîmé jusqu'à sa décision.
    'blocks_circulation_types' => ['missing', 'reappeared'],
    // Les états de préparation refusés : signaler un colis (« manquant », « endommagé ») reste possible.
    'refused_preparation_targets' => ['prepared'],
    // Les états constatés au retour (`mobile.returns.conditions`) qui ouvrent une anomalie « endommagé ».
    'damaged_conditions' => ['damaged'],
    // L'état constaté quand le responsable confirme sans en préciser.
    'found_condition' => 'ok',
];
