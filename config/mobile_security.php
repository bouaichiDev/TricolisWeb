<?php

declare(strict_types=1);

/*
|--------------------------------------------------------------------------
| Application mobile : ce qu'un compte peut consommer
|--------------------------------------------------------------------------
|
| `deviceUid` est choisi par le client : tout ce qui se compte par appareil se
| contourne en en déclarant d'autres. Ces bornes se comptent donc par compte. Elles
| doivent laisser passer une journée de tournée chargée : un dépassement répond 429
| à reprendre, jamais un refus définitif, et aucune preuve ne se perd sur l'appareil.
*/

return [
    // Non révoqués et vus depuis moins que la durée d'un jeton : au-delà, l'appareil n'a plus de jeton valable et rend sa place.
    'max_active_devices' => (int) env('MOBILE_MAX_ACTIVE_DEVICES', 5),

    // Par compte, en plus des plafonds par appareil de `mobile.rate_limits`. Trois fois celui d'un appareil : un remplacement ou un poste partagé passent.
    'per_user_per_minute' => [
        'sync' => (int) env('MOBILE_USER_SYNC_RATE_LIMIT', 180),
        'bootstrap' => (int) env('MOBILE_USER_BOOTSTRAP_RATE_LIMIT', 720),
        'media' => (int) env('MOBILE_USER_MEDIA_RATE_LIMIT', 900),
    ],

    // Échecs de connexion par adresse, toutes IP confondues, en plus des cinq par IP et adresse.
    'logins_per_email_per_minute' => (int) env('MOBILE_LOGIN_EMAIL_RATE_LIMIT', 20),

    // Médias neufs par compte, sur 24 h à partir du premier : un renvoi après coupure ne compte pas et n'est jamais refusé.
    'media_daily' => [
        'files' => (int) env('MOBILE_MEDIA_DAILY_FILES', 1000),
        'megabytes' => (int) env('MOBILE_MEDIA_DAILY_MEGABYTES', 2048),
    ],

    // Média jamais rattaché, purgé après ce délai : toujours plus long que `mobile.driver.max_offline_days`, sinon la commande refuse.
    'unattached_media_days' => (int) env('MOBILE_UNATTACHED_MEDIA_DAYS', 30),

    // Statuts de fiche (référentiel `driver`) qui ouvrent l'espace chauffeur. Tout autre code le ferme, même ajouté plus tard.
    'driver_active_statuses' => ['active'],
];
