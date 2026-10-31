<?php

declare(strict_types=1);
use App\Modules\Mobile\Sync\Handlers\CheckReceptionPackageHandler;
use App\Modules\Mobile\Sync\Handlers\ClaimHandler;
use App\Modules\Mobile\Sync\Handlers\CloseReceptionHandler;
use App\Modules\Mobile\Sync\Handlers\CloseServiceHandler;
use App\Modules\Mobile\Sync\Handlers\DeliverHandler;
use App\Modules\Mobile\Sync\Handlers\DepartHandler;
use App\Modules\Mobile\Sync\Handlers\DeviceHeartbeat;
use App\Modules\Mobile\Sync\Handlers\LoadHandler;
use App\Modules\Mobile\Sync\Handlers\PrepareHandler;
use App\Modules\Mobile\Sync\Handlers\PreparePhotoHandler;
use App\Modules\Mobile\Sync\Handlers\ProofHandler;
use App\Modules\Mobile\Sync\Handlers\ReceptionPhotoHandler;
use App\Modules\Mobile\Sync\Handlers\ServiceEndHandler;
use App\Modules\Mobile\Sync\Handlers\ServiceStartHandler;
use App\Modules\Mobile\Sync\Handlers\StopArriveHandler;
use App\Modules\Mobile\Sync\Handlers\StopCompleteHandler;
use App\Modules\Mobile\Sync\Handlers\StopSkipHandler;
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
        StopArriveHandler::class,
        StopCompleteHandler::class,
        StopSkipHandler::class,
        DeliverHandler::class,
        CloseServiceHandler::class,
        ServiceStartHandler::class,
        ServiceEndHandler::class,
        ProofHandler::class,
        ClaimHandler::class,
    ],
    // Statuts d'emplacement où l'on peut ranger un colis (référentiel `stock_location`).
    'depot' => [
        'storable_location_statuses' => ['active'],
        // Codes du référentiel `order_service_package` : à préparer, et prêt (posé d'un geste par le scan).
        'preparation' => ['pending' => 'pending', 'ready' => 'prepared'],
        // Codes d'une ligne de service : colis parti pour de bon (livré), ou dans un camion tant que sa tournée est active.
        'gone_statuses' => ['delivered'],
        'in_truck_statuses' => ['loaded', 'refused', 'not_delivered'],
    ],
    // Codes du même référentiel côté chauffeur : prêt à charger, et chargé (posé par le scan au camion).
    'driver' => [
        'loading' => ['ready' => 'prepared', 'loaded' => 'loaded'],
        // Issues d'un colis à l'arrêt (codes `order_service_package`), et celle posée d'un geste.
        'delivery' => ['delivered' => 'delivered', 'outcomes' => ['delivered', 'refused', 'not_delivered']],
        // Issues d'un service offertes au chauffeur (codes `order_service`) ; la transition doit exister au référentiel.
        'service_outcomes' => ['completed', 'failed', 'customer_no_response'],
        // Statut de la tournée au départ (référentiel `tour`) : sans transition depuis l'état actuel, pas de départ.
        'depart_status' => 'in_progress',
        // Statut posé au démarrage d'une prestation, si la transition existe au référentiel.
        'service_started' => 'in_progress',
        // Statuts que le chauffeur ne modifie plus (issue posée).
        'service_final' => ['completed', 'failed', 'customer_no_response'],
        // Durée d'une prestation : heures de l'appareil retenues si elles ne sont pas en avance de plus de
        // `clock_skew_minutes` sur le serveur et ne dépassent pas `max_service_minutes` ; sinon heures serveur.
        'clock_skew_minutes' => (int) env('MOBILE_CLOCK_SKEW_MINUTES', 5),
        'max_service_minutes' => (int) env('MOBILE_MAX_SERVICE_MINUTES', 720),
        // Cycle de vie validé (2026-11-01), appliqué par `php artisan tricolis:service-lifecycle --apply` et le seeder.
        // planned → completed : une livraison simple (non chronométrée) se clôt sans passer par « en cours ».
        'service_lifecycle' => [
            'planned' => ['in_progress', 'completed', 'failed', 'customer_no_response'],
            'in_progress' => ['completed', 'failed', 'customer_no_response'],
        ],
        // Issues qui exigent un motif (le chauffeur dit pourquoi).
        'service_reasons' => ['failed', 'customer_no_response'],
        // Types de réclamation proposés au chauffeur (`claims.claim_type` est un texte libre partout ailleurs).
        'claim_types' => [
            'damaged' => 'Article abîmé',
            'missing' => 'Article manquant',
            'assembly_impossible' => 'Montage impossible',
            'customer_dispute' => 'Litige avec le client',
            'other' => 'Autre',
        ],
    ],
    'breaks' => [
        'after_minutes' => (int) env('MOBILE_BREAK_AFTER_MINUTES', 240),
        'duration_minutes' => (int) env('MOBILE_BREAK_DURATION_MINUTES', 45),
    ],
];
