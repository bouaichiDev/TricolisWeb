<?php

declare(strict_types=1);
use App\Modules\Mobile\Sync\Handlers\CheckReceptionPackageHandler;
use App\Modules\Mobile\Sync\Handlers\CloseReceptionHandler;
use App\Modules\Mobile\Sync\Handlers\DepartHandler;
use App\Modules\Mobile\Sync\Handlers\DeviceHeartbeat;
use App\Modules\Mobile\Sync\Handlers\LoadHandler;
use App\Modules\Mobile\Sync\Handlers\PrepareHandler;
use App\Modules\Mobile\Sync\Handlers\PreparePhotoHandler;
use App\Modules\Mobile\Sync\Handlers\ReceptionPhotoHandler;
use App\Modules\Mobile\Sync\Handlers\StorePackageHandler;

/*
|--------------------------------------------------------------------------
| Application mobile (Dépôt, Chauffeur)
|--------------------------------------------------------------------------
|
| Un jeton mobile vit longtemps : l'application travaille hors ligne des
| journées entières et ne doit pas perdre sa session en tournée. La
| révocation passe par l'appareil (back-office), revérifiée à chaque requête.
|
| La règle de pause est la règle opérationnelle communiquée (45 min après
| 4 h de travail) : paramétrable, servie à l'application et mise en cache.
| Elle ne remplace pas les obligations légales, à valider par le métier.
*/

return [
    'protocol' => 1,
    'token_ttl_minutes' => (int) env('MOBILE_TOKEN_TTL_MINUTES', 43200),
    'rate_limits' => [
        'logins_per_minute' => (int) env('MOBILE_LOGIN_RATE_LIMIT', 30),
        'api_per_minute' => (int) env('MOBILE_RATE_LIMIT', 300),
        'sync_per_minute' => (int) env('MOBILE_SYNC_RATE_LIMIT', 60),
    ],
    'sync' => [
        'max_operations' => 200,
        'page_size' => 500,
        'max_media_kilobytes' => 10240,
    ],
    // Types d'opérations appliqués par le serveur ; chaque phase y ajoute les siens.
    'operations' => [
        DeviceHeartbeat::class,
        CheckReceptionPackageHandler::class,
        CloseReceptionHandler::class,
        ReceptionPhotoHandler::class,
        StorePackageHandler::class,
        PrepareHandler::class,
        PreparePhotoHandler::class,
        LoadHandler::class,
        DepartHandler::class,
    ],
    // Statuts d'emplacement où l'on peut ranger un colis (référentiel `stock_location`).
    'depot' => [
        'storable_location_statuses' => ['active'],
        // Codes du référentiel `order_service_package` : à préparer, et prêt (posé d'un geste par le scan).
        'preparation' => ['pending' => 'pending', 'ready' => 'prepared'],
    ],
    // Codes du même référentiel côté chauffeur : prêt à charger, et chargé (posé par le scan au camion).
    'driver' => [
        'loading' => ['ready' => 'prepared', 'loaded' => 'loaded'],
    ],
    'breaks' => [
        'after_minutes' => (int) env('MOBILE_BREAK_AFTER_MINUTES', 240),
        'duration_minutes' => (int) env('MOBILE_BREAK_DURATION_MINUTES', 45),
    ],
];
