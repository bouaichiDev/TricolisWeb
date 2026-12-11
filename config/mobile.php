<?php

declare(strict_types=1);
use App\Modules\Mobile\Sync\Handlers\CheckReceptionPackageHandler;
use App\Modules\Mobile\Sync\Handlers\ClaimHandler;
use App\Modules\Mobile\Sync\Handlers\CloseReceptionHandler;
use App\Modules\Mobile\Sync\Handlers\CloseReturnHandler;
use App\Modules\Mobile\Sync\Handlers\CloseServiceHandler;
use App\Modules\Mobile\Sync\Handlers\CollectionDeclareHandler;
use App\Modules\Mobile\Sync\Handlers\CompleteTourHandler;
use App\Modules\Mobile\Sync\Handlers\ConfirmReturnHandler;
use App\Modules\Mobile\Sync\Handlers\DeliverHandler;
use App\Modules\Mobile\Sync\Handlers\DepartHandler;
use App\Modules\Mobile\Sync\Handlers\DepotClaimHandler;
use App\Modules\Mobile\Sync\Handlers\DeviceHeartbeat;
use App\Modules\Mobile\Sync\Handlers\DriverActivityEndHandler;
use App\Modules\Mobile\Sync\Handlers\DriverActivityStartHandler;
use App\Modules\Mobile\Sync\Handlers\FinishPreparationHandler;
use App\Modules\Mobile\Sync\Handlers\InventoryOpenHandler;
use App\Modules\Mobile\Sync\Handlers\InventoryScanHandler;
use App\Modules\Mobile\Sync\Handlers\InventorySubmitHandler;
use App\Modules\Mobile\Sync\Handlers\LabelPrintHandler;
use App\Modules\Mobile\Sync\Handlers\LoadHandler;
use App\Modules\Mobile\Sync\Handlers\LocationSaveHandler;
use App\Modules\Mobile\Sync\Handlers\PackageAliasHandler;
use App\Modules\Mobile\Sync\Handlers\PalletCreateHandler;
use App\Modules\Mobile\Sync\Handlers\PalletPackageHandler;
use App\Modules\Mobile\Sync\Handlers\PalletPackageRemoveHandler;
use App\Modules\Mobile\Sync\Handlers\PalletStoreHandler;
use App\Modules\Mobile\Sync\Handlers\PickupHandler;
use App\Modules\Mobile\Sync\Handlers\PrepareHandler;
use App\Modules\Mobile\Sync\Handlers\PreparePhotoHandler;
use App\Modules\Mobile\Sync\Handlers\ProofHandler;
use App\Modules\Mobile\Sync\Handlers\ProvisionalPackageHandler;
use App\Modules\Mobile\Sync\Handlers\ReceptionPhotoHandler;
use App\Modules\Mobile\Sync\Handlers\ReportReceptionExceptionHandler;
use App\Modules\Mobile\Sync\Handlers\RestituteHandler;
use App\Modules\Mobile\Sync\Handlers\ServiceEndHandler;
use App\Modules\Mobile\Sync\Handlers\ServiceStartHandler;
use App\Modules\Mobile\Sync\Handlers\StopArriveHandler;
use App\Modules\Mobile\Sync\Handlers\StopCompleteHandler;
use App\Modules\Mobile\Sync\Handlers\StopSkipHandler;
use App\Modules\Mobile\Sync\Handlers\StorePackageHandler;
use App\Modules\Mobile\Sync\Handlers\SubmitReturnHandler;
use App\Modules\Mobile\Sync\Handlers\TransferCancelHandler;
use App\Modules\Mobile\Sync\Handlers\TransferCreateHandler;
use App\Modules\Mobile\Sync\Handlers\TransferLoadHandler;
use App\Modules\Mobile\Sync\Handlers\TransferPackageHandler;
use App\Modules\Mobile\Sync\Handlers\TransferShipHandler;
use App\Modules\Mobile\Sync\Handlers\UnloadHandler;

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
    // Protocole courant, et le plus ancien encore servi : l'appareil plus ancien reçoit un 426 et garde sa file.
    'protocol' => 1,
    'protocol_min' => (int) env('MOBILE_PROTOCOL_MIN', 1),
    'token_ttl_minutes' => (int) env('MOBILE_TOKEN_TTL_MINUTES', 43200),
    'rate_limits' => [
        'logins_per_minute' => (int) env('MOBILE_LOGIN_RATE_LIMIT', 30),
        'api_per_minute' => (int) env('MOBILE_RATE_LIMIT', 300),
        'sync_per_minute' => (int) env('MOBILE_SYNC_RATE_LIMIT', 60),
        // Pages du téléchargement initial, à part : 50 000 colis en font une centaine, qui ne doivent ni heurter le plafond ni priver l'envoi.
        'bootstrap_per_minute' => (int) env('MOBILE_BOOTSTRAP_RATE_LIMIT', 240),
        'media_per_minute' => (int) env('MOBILE_MEDIA_RATE_LIMIT', 300),
    ],
    'sync' => [
        'max_operations' => 200,
        'page_size' => 500,
        'max_media_kilobytes' => 10240,
        // Durée maximale d'un lot, sous la limite de PHP (30 s sous FPM) : le reste répond `retry` / `held`, et l'appareil le renvoie.
        'time_budget_seconds' => (int) env('MOBILE_SYNC_TIME_BUDGET', 20),
        // Listes d'identifiants liées en paramètres : au-delà de quelques milliers, MySQL compare chaque ligne à toute la liste (57 s mesurées).
        'id_chunk' => (int) env('MOBILE_SYNC_ID_CHUNK', 1000),
        // Au-delà, plus de delta (410) : téléchargement initial, reprenable (7 jours de delta frôlent la limite de PHP : 30 s mesurées).
        'max_delta_days' => (int) env('MOBILE_SYNC_MAX_DELTA_DAYS', 3),
        // Recul du curseur rendu : une écriture validée après sa lecture n'est jamais manquée, une ligne re-servie la remplace.
        'cursor_overlap_seconds' => (int) env('MOBILE_SYNC_CURSOR_OVERLAP', 120),
    ],
    // Preuve, livraison, restitution ou encaissement refusé : ce qu'en garde l'audit (`mobile_operation.rejected`) : les champs listés, les médias seulement comptés.
    'rejected_evidence' => [
        'max_field_length' => 500,
        'types' => [
            'tour.stop.proof' => ['fields' => ['orderServiceId', 'recipientName', 'signerInformed', 'noSignatureReason', 'remark'], 'media' => ['signature' => 'signatureSha256', 'photos' => 'photoSha256s']],
            'tour.package.deliver' => ['fields' => ['servicePackageId', 'packageBarcode', 'status', 'reason'], 'media' => []],
            'tour.package.restitute' => ['fields' => ['servicePackageId', 'packageBarcode', 'condition', 'reason'], 'media' => ['photos' => 'photoSha256s']],
            'tour.collection.declare' => ['fields' => ['stopId', 'orderServiceId', 'amount', 'currency', 'method', 'reference'], 'media' => ['photos' => 'photoSha256s']],
        ],
    ],
    // Types d'opérations appliqués par le serveur ; chaque phase y ajoute les siens.
    'operations' => [
        DeviceHeartbeat::class,
        CheckReceptionPackageHandler::class,
        CloseReceptionHandler::class,
        ReceptionPhotoHandler::class,
        ReportReceptionExceptionHandler::class,
        StorePackageHandler::class,
        PackageAliasHandler::class, LocationSaveHandler::class, ProvisionalPackageHandler::class, LabelPrintHandler::class,
        PalletCreateHandler::class, PalletPackageHandler::class, PalletPackageRemoveHandler::class, PalletStoreHandler::class,
        // Retrait client, transferts entre dépôts, inventaire des colis (finalisation du mobile dépôt).
        PickupHandler::class,
        TransferCreateHandler::class, TransferPackageHandler::class, TransferLoadHandler::class, TransferShipHandler::class, TransferCancelHandler::class,
        InventoryOpenHandler::class, InventoryScanHandler::class, InventorySubmitHandler::class,
        PrepareHandler::class, FinishPreparationHandler::class,
        PreparePhotoHandler::class,
        LoadHandler::class,
        DepartHandler::class,
        CompleteTourHandler::class,
        StopArriveHandler::class, StopCompleteHandler::class, StopSkipHandler::class,
        DeliverHandler::class,
        CloseServiceHandler::class,
        ServiceStartHandler::class, ServiceEndHandler::class,
        ProofHandler::class,
        ClaimHandler::class, DepotClaimHandler::class,
        CollectionDeclareHandler::class,
        UnloadHandler::class, RestituteHandler::class,
        SubmitReturnHandler::class, ConfirmReturnHandler::class, CloseReturnHandler::class,
        DriverActivityStartHandler::class, DriverActivityEndHandler::class,
    ],
    // Statuts d'emplacement où l'on peut ranger un colis (référentiel `stock_location`).
    'depot' => [
        // `temporary` : emplacement d'attente (quai, zone tampon) où l'on range aussi, signalé « Temporaire » à l'agent (écart 13).
        'storable_location_statuses' => ['active', 'temporary'],
        // Statuts qu'un emplacement peut prendre depuis l'appareil (création, modification) ; supprimer reste au back-office.
        'manageable_location_statuses' => ['active', 'temporary', 'inactive', 'blocked'],
        'temporary_location_statuses' => ['temporary'],
        // Comment le code a été saisi (`entryMode` du constat, du rangement, de la préparation), reporté à l'audit.
        'entry_modes' => ['scanner', 'camera', 'manual'],
        // Codes du référentiel `order_service_package` : à préparer, et prêt (posé d'un geste par le scan).
        'preparation' => ['pending' => 'pending', 'ready' => 'prepared'],
        // La préparation s'arrête au chargement : ces codes ne se posent pas à la préparation (chaîne de garde)…
        'prepare_refused_targets' => ['loaded', 'unloaded', 'returned', 'delivered', 'refused', 'not_delivered'],
        // … et ceux-ci ne se re-préparent pas. « Retourné » se re-prépare : le colis est au dépôt, il peut repartir.
        'prepare_refused_sources' => ['loaded', 'unloaded', 'delivered', 'refused', 'not_delivered'],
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
        // Statut de la tournée à la clôture par le chauffeur (référentiel `tour`) : sans transition depuis l'état actuel, pas de clôture.
        'complete_status' => 'completed',
        // Clôture avec anomalies (colis dans le camion, retour non déclaré, service sans issue, activité ouverte, colis non
        // retrouvé) : permise, avec motif, listée à l'audit. Les arrêts ouverts bloquent toujours. Les services dans un statut
        // `settled_services` ne regardent plus le chauffeur : ce ne sont pas des services sans issue.
        'completion' => [
            'allow_with_anomalies' => (bool) env('MOBILE_COMPLETION_ALLOW_ANOMALIES', true),
            'require_reason' => (bool) env('MOBILE_COMPLETION_REQUIRE_REASON', true),
            'settled_services' => ['cancelled', 'invoiced'],
        ],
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
        'service_lifecycle' => ['planned' => ['in_progress', 'completed', 'failed', 'customer_no_response'], 'in_progress' => ['completed', 'failed', 'customer_no_response']],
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
        // Moyens d'encaissement que le chauffeur déclare (`collection_declarations.method`) ; le back-office valide.
        'collection' => ['methods' => ['cash' => 'Espèces', 'card_terminal' => 'Terminal de paiement', 'cheque' => 'Chèque']],
        // Activités déclarées par le chauffeur (`driver_activities.activity_type`) : une seule ouverte par type ;
        // les types exclusifs (pause, attente) ne s'ouvrent ni ne se chevauchent entre eux. Heures de l'appareil
        // officielles si ordonnées, pas en avance (`clock_skew_minutes`), d'une durée plausible et pas plus anciennes
        // que `max_offline_days` à la réception ; un écart d'horloge connu (`sentAtDevice`) les corrige d'abord.
        'max_offline_days' => (int) env('MOBILE_MAX_OFFLINE_DAYS', 7),
        'activities' => ['work' => 'Service', 'break' => 'Pause', 'waiting' => 'Attente'],
        'exclusive_activities' => ['break', 'waiting'],
        // Rôles des types dans le résumé du jour : le service borne la journée de travail (prise → fin), la pause
        // remet à zéro le compteur de la règle `mobile.breaks` quand elle dure assez.
        'work_activity' => 'work',
        'break_activity' => 'break',
        'max_activity_minutes' => (int) env('MOBILE_MAX_ACTIVITY_MINUTES', 960),
        // Au-delà, une pause est signalée au back-office et sur l'appareil (`ActivityAnomaly`) : une alerte, jamais une correction.
        'long_break_minutes' => (int) env('MOBILE_LONG_BREAK_MINUTES', 120),
    ],
    // Retour de tournée au dépôt (codes `order_service_package`) : se déchargent les colis encore dans le camion ;
    // le scan du chauffeur pose « déchargé » (à confirmer), la confirmation du dépôt « retourné ». Un colis livré
    // ne se décharge pas. États constatés au déchargement, et ceux qui exigent un motif.
    'returns' => [
        'returnable' => ['loaded', 'refused', 'not_delivered'],
        'unloaded' => 'unloaded',
        'returned' => 'returned',
        'conditions' => ['ok' => 'Bon état', 'damaged' => 'Endommagé'],
        'reason_conditions' => ['damaged'],
        // Fenêtre des tournées parties sans retour commencé : les N derniers jours. Un retour commencé est servi à tout âge.
        'window_days' => (int) env('MOBILE_RETURNS_WINDOW_DAYS', 7),
        // Statuts de tournée terminaux (référentiel `tour`) : le retour se clôt sans attendre la déclaration du chauffeur.
        'terminal_tour_statuses' => ['completed', 'cancelled'],
        // Statuts qui disent à eux seuls qu'une tournée est partie, pour les instantanés (sans heure de départ posée).
        'departed_tour_statuses' => ['in_progress', 'completed'],
        // Les chargements d'une tournée se cherchent dans l'audit à partir de sa date moins cette marge (jours).
        'audit_margin_days' => (int) env('MOBILE_RETURNS_AUDIT_MARGIN_DAYS', 30),
    ],
    'breaks' => ['after_minutes' => (int) env('MOBILE_BREAK_AFTER_MINUTES', 240), 'duration_minutes' => (int) env('MOBILE_BREAK_DURATION_MINUTES', 45)],
];
