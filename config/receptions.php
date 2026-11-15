<?php

declare(strict_types=1);

/*
|--------------------------------------------------------------------------
| Réceptions : clôture exceptionnelle, exceptions « colis inconnu »
|--------------------------------------------------------------------------
|
| Les statuts des exceptions sont ceux du référentiel (`statuses`, source
| `reception_exception`) ; ici, le rôle de chaque code dans la logique, pour
| qu'aucun code ne soit écrit en dur. Une exception ne crée jamais de colis,
| de réception ni de lien : la création exceptionnelle reste à décider (écart 4).
*/

return [
    // Clôture partielle : motif obligatoire, au moins tant de caractères.
    'close' => ['reason_min' => 3],
    'exceptions' => [
        'statuses' => ['open' => 'open', 'resolved' => 'resolved', 'rejected' => 'rejected'],
        // Libellés semés dans le référentiel, réglables ensuite à l'écran des statuts.
        'status_labels' => ['open' => 'Ouverte', 'resolved' => 'Traitée', 'rejected' => 'Rejetée'],
        // Issues du traitement au back-office, et le rôle de statut que chacune pose.
        'outcomes' => [
            'other_reception' => ['label' => 'Colis d’une autre réception', 'status' => 'resolved'],
            'returned_to_supplier' => ['label' => 'Rejeté, renvoyé au fournisseur', 'status' => 'rejected'],
            // La décision seule : la création exceptionnelle elle-même n'existe pas encore.
            'exceptional_creation' => ['label' => 'Création exceptionnelle à faire', 'status' => 'resolved'],
        ],
    ],
    // Causes codées d'un dommage constaté (écart 8), choisies au constat « endommagé » : code => libellé.
    // Reportées à l'audit du constat et dans le motif de l'anomalie « endommagé » ouverte par lui (écart 3).
    'damage_causes' => [
        'crushed' => 'Écrasé',
        'torn' => 'Déchiré ou ouvert',
        'wet' => 'Mouillé',
        'pierced' => 'Percé',
        'missing_parts' => 'Contenu manquant',
        'other' => 'Autre',
    ],
    // Motifs codés d'un refus (colis présenté, non accepté) : code => libellé. Vide tant que le métier ne
    // les a pas fournis (docs/depot/decisions.md) ; le motif écrit est exigé dans tous les cas.
    'refusal_causes' => [],
    // Les causes qui ne disent pas assez à elles seules : le commentaire devient obligatoire.
    // Sans cause (constat du back-office), il l'est toujours.
    'damage_causes_requiring_comment' => ['other'],
];
