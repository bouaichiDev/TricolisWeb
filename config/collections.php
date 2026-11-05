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
| sont dans `mobile.driver.collection.methods`.
*/

return [
    'statuses' => ['pending' => 'pending', 'settled' => 'settled'],
    'declaration_statuses' => ['declared' => 'declared', 'validated' => 'validated', 'rejected' => 'rejected'],
];
