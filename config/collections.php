<?php

declare(strict_types=1);

/*
|--------------------------------------------------------------------------
| Encaissements sur un service
|--------------------------------------------------------------------------
|
| Les codes que le code désigne dans les référentiels `order_service_collection`
| et `collection_declaration` (semés par `CollectionStatusSeeder`). Les transitions
| restent dans `status_transitions`. Les moyens de paiement offerts au chauffeur
| sont dans `mobile.driver.collection.methods` ; une organisation peut n'en garder
| qu'une partie (`organizations.settings.collections.methods`, `CollectionMethods`).
*/

return [
    'statuses' => ['pending' => 'pending', 'settled' => 'settled'],
    'declaration_statuses' => ['declared' => 'declared', 'validated' => 'validated', 'rejected' => 'rejected'],
    // Même service, montant, moyen et référence à moins de tant de minutes : « doublon possible », signalé, jamais fusionné.
    'duplicate_window_minutes' => (int) env('COLLECTIONS_DUPLICATE_WINDOW_MINUTES', 10),
    // Services dont l'issue est connue (référentiel `order_service`) : un validé sous l'attendu y est un écart.
    'gap_service_statuses' => ['completed', 'failed', 'customer_no_response', 'invoiced'],
    // Justificatifs d'une déclaration (reçu, chèque) : type des documents rattachés, et combien au plus.
    'evidence' => ['document_type' => 'collection_evidence', 'max_photos' => 5],
];
