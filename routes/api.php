<?php

use App\Http\Controllers\Api\V1\Addresses\AddressContactController;
use App\Http\Controllers\Api\V1\Addresses\AddressController;
use App\Http\Controllers\Api\V1\Addresses\AddressLinkController;
use App\Http\Controllers\Api\V1\Addresses\AddressValidationController;
use App\Http\Controllers\Api\V1\Agencies\AgencyController;
use App\Http\Controllers\Api\V1\Agencies\DepotController;
use App\Http\Controllers\Api\V1\Audit\AuditLogController;
use App\Http\Controllers\Api\V1\Auth\AuthController;
use App\Http\Controllers\Api\V1\Auth\PasswordResetController;
use App\Http\Controllers\Api\V1\Auth\ProfileController;
use App\Http\Controllers\Api\V1\Auth\SessionController;
use App\Http\Controllers\Api\V1\Billing\BillableServiceController;
use App\Http\Controllers\Api\V1\Billing\InvoiceClosureController;
use App\Http\Controllers\Api\V1\Billing\InvoiceController;
use App\Http\Controllers\Api\V1\Billing\InvoiceDocumentController;
use App\Http\Controllers\Api\V1\Billing\InvoiceLineController;
use App\Http\Controllers\Api\V1\Billing\InvoiceRepricingController;
use App\Http\Controllers\Api\V1\Catalogs\CustomerCatalogController;
use App\Http\Controllers\Api\V1\Catalogs\CustomerCatalogItemController;
use App\Http\Controllers\Api\V1\Claims\ClaimController;
use App\Http\Controllers\Api\V1\Client\ClientIdentityController;
use App\Http\Controllers\Api\V1\Client\ClientOrderController;
use App\Http\Controllers\Api\V1\Client\ClientOrderImportController;
use App\Http\Controllers\Api\V1\Communications\CommunicationAttachmentController;
use App\Http\Controllers\Api\V1\Communications\CommunicationRuleController;
use App\Http\Controllers\Api\V1\Communications\NotificationController;
use App\Http\Controllers\Api\V1\Communications\OrderCommunicationController;
use App\Http\Controllers\Api\V1\Communications\OrderCommunicationStateController;
use App\Http\Controllers\Api\V1\Contacts\ContactController;
use App\Http\Controllers\Api\V1\Contacts\ContactLinkController;
use App\Http\Controllers\Api\V1\Customers\CustomerController;
use App\Http\Controllers\Api\V1\Customers\CustomerPortalUserController;
use App\Http\Controllers\Api\V1\Customers\CustomerSiteController;
use App\Http\Controllers\Api\V1\Dashboard\DashboardController;
use App\Http\Controllers\Api\V1\Dashboard\DashboardWidgetController;
use App\Http\Controllers\Api\V1\DepotFlows\DepotFlowController;
use App\Http\Controllers\Api\V1\Depots\DepotDockController;
use App\Http\Controllers\Api\V1\Depots\DepotUserController;
use App\Http\Controllers\Api\V1\Documents\DocumentController;
use App\Http\Controllers\Api\V1\Documents\DocumentLinkController;
use App\Http\Controllers\Api\V1\Drivers\DriverActivityController;
use App\Http\Controllers\Api\V1\Drivers\DriverController;
use App\Http\Controllers\Api\V1\Drivers\DriverTimesController;
use App\Http\Controllers\Api\V1\Drivers\TeamController;
use App\Http\Controllers\Api\V1\Exports\ExportConfigurationController;
use App\Http\Controllers\Api\V1\Exports\ExportJobController;
use App\Http\Controllers\Api\V1\Fleet\TrailerController;
use App\Http\Controllers\Api\V1\Fleet\VehicleController;
use App\Http\Controllers\Api\V1\Identity\MemberPasswordController;
use App\Http\Controllers\Api\V1\Identity\MobileDeviceController;
use App\Http\Controllers\Api\V1\Identity\OrganizationUserController;
use App\Http\Controllers\Api\V1\Identity\PermissionController;
use App\Http\Controllers\Api\V1\Identity\RoleController;
use App\Http\Controllers\Api\V1\Identity\RoleDashboardController;
use App\Http\Controllers\Api\V1\Identity\RoleMenuController;
use App\Http\Controllers\Api\V1\Identity\RoleMenuGroupController;
use App\Http\Controllers\Api\V1\Identity\UserController;
use App\Http\Controllers\Api\V1\Integrations\ApiConfigurationController;
use App\Http\Controllers\Api\V1\Integrations\ImportConfigurationController;
use App\Http\Controllers\Api\V1\Integrations\ImportConnectionController;
use App\Http\Controllers\Api\V1\Integrations\ImportOrdersController;
use App\Http\Controllers\Api\V1\Integrations\ImportPreviewController;
use App\Http\Controllers\Api\V1\Integrations\ImportRunController;
use App\Http\Controllers\Api\V1\Integrations\OrganizationApiConfigurationController;
use App\Http\Controllers\Api\V1\Integrations\OrganizationMailConfigurationController;
use App\Http\Controllers\Api\V1\Mobile\MobileAppReleaseController;
use App\Http\Controllers\Api\V1\Orders\OrderController;
use App\Http\Controllers\Api\V1\Orders\OrderDocumentController;
use App\Http\Controllers\Api\V1\Orders\OrderHistoryController;
use App\Http\Controllers\Api\V1\Orders\OrderLineController;
use App\Http\Controllers\Api\V1\Orders\OrderServiceContactController;
use App\Http\Controllers\Api\V1\Orders\OrderServiceController;
use App\Http\Controllers\Api\V1\Orders\OrderServiceDeliveryNoteController;
use App\Http\Controllers\Api\V1\Orders\OrderServicePackageController;
use App\Http\Controllers\Api\V1\Orders\OrderStockPlanController;
use App\Http\Controllers\Api\V1\Orders\ServiceController;
use App\Http\Controllers\Api\V1\Orders\ServiceRequirementController;
use App\Http\Controllers\Api\V1\Organizations\MenuController;
use App\Http\Controllers\Api\V1\Organizations\OrganizationController;
use App\Http\Controllers\Api\V1\Organizations\OrganizationLogoController;
use App\Http\Controllers\Api\V1\Organizations\SubscriptionController;
use App\Http\Controllers\Api\V1\Packages\LabelPrintController;
use App\Http\Controllers\Api\V1\Packages\PackageAnomalyActionController;
use App\Http\Controllers\Api\V1\Packages\PackageAnomalyController;
use App\Http\Controllers\Api\V1\Packages\PackageBarcodeController;
use App\Http\Controllers\Api\V1\Packages\PackageController;
use App\Http\Controllers\Api\V1\Packages\PackageLineController;
use App\Http\Controllers\Api\V1\Planning\PlanningPoolController;
use App\Http\Controllers\Api\V1\Planning\ResourceAvailabilityController;
use App\Http\Controllers\Api\V1\Platform\AccessRequestController;
use App\Http\Controllers\Api\V1\Platform\ConfigurationController;
use App\Http\Controllers\Api\V1\Pricing\FormulaController;
use App\Http\Controllers\Api\V1\Pricing\PrebillingController;
use App\Http\Controllers\Api\V1\Pricing\PriceListController;
use App\Http\Controllers\Api\V1\Pricing\PriceMatrixController;
use App\Http\Controllers\Api\V1\Pricing\PriceRuleController;
use App\Http\Controllers\Api\V1\Pricing\PricingVariableController;
use App\Http\Controllers\Api\V1\ProofOfDelivery\ProofOfDeliveryController;
use App\Http\Controllers\Api\V1\Providers\ProviderController;
use App\Http\Controllers\Api\V1\Providers\ProviderPortalUserController;
use App\Http\Controllers\Api\V1\ProviderSettlements\ProviderSettlementController;
use App\Http\Controllers\Api\V1\ProviderSettlements\ProviderSettlementLineController;
use App\Http\Controllers\Api\V1\ProviderSettlements\SettleableServiceController;
use App\Http\Controllers\Api\V1\Receptions\ExceptionalCreationController;
use App\Http\Controllers\Api\V1\Receptions\ProvisionalPackageController;
use App\Http\Controllers\Api\V1\Receptions\ReceptionController;
use App\Http\Controllers\Api\V1\Receptions\ReceptionExceptionController;
use App\Http\Controllers\Api\V1\Receptions\ReceptionPackageController;
use App\Http\Controllers\Api\V1\Resources\HandlingEquipmentController;
use App\Http\Controllers\Api\V1\Resources\MeasurementUnitController;
use App\Http\Controllers\Api\V1\Resources\QualificationController;
use App\Http\Controllers\Api\V1\Resources\ResourceCapacityController;
use App\Http\Controllers\Api\V1\Resources\ResourceCostController;
use App\Http\Controllers\Api\V1\Resources\ResourceHistoryController;
use App\Http\Controllers\Api\V1\Resources\ResourceQualificationController;
use App\Http\Controllers\Api\V1\Resources\UnavailabilityController;
use App\Http\Controllers\Api\V1\Resources\WorkScheduleController;
use App\Http\Controllers\Api\V1\Statuses\StatusController;
use App\Http\Controllers\Api\V1\Statuses\StatusDefaultController;
use App\Http\Controllers\Api\V1\Statuses\StatusPropagationController;
use App\Http\Controllers\Api\V1\Statuses\StatusTransitionController;
use App\Http\Controllers\Api\V1\Stock\StockAdjustmentRequestController;
use App\Http\Controllers\Api\V1\Stock\StockBalanceController;
use App\Http\Controllers\Api\V1\Stock\StockItemController;
use App\Http\Controllers\Api\V1\Stock\StockLocationController;
use App\Http\Controllers\Api\V1\Stock\StockMovementController;
use App\Http\Controllers\Api\V1\Stock\StockReservationController;
use App\Http\Controllers\Api\V1\Templates\TemplateController;
use App\Http\Controllers\Api\V1\Tours\TourController;
use App\Http\Controllers\Api\V1\Tours\TourCostController;
use App\Http\Controllers\Api\V1\Tours\TourCrewController;
use App\Http\Controllers\Api\V1\Tours\TourHandlingEquipmentController;
use App\Http\Controllers\Api\V1\Tours\TourOptimizationController;
use App\Http\Controllers\Api\V1\Tours\TourPeriodAssignmentController;
use App\Http\Controllers\Api\V1\Tours\TourPeriodController;
use App\Http\Controllers\Api\V1\Tours\TourPlanningController;
use App\Http\Controllers\Api\V1\Tours\TourRouteController;
use App\Http\Controllers\Api\V1\Tours\TourRouteEstimateController;
use App\Http\Controllers\Api\V1\Tours\TourStatusController;
use App\Http\Controllers\Api\V1\Tours\TourStopController;
use App\Http\Controllers\Api\V1\Tours\TourStopServiceController;
use App\Http\Controllers\Api\V1\Tours\TourTrailerController;
use App\Http\Controllers\Api\V1\Tracking\OrderPositionController;
use App\Http\Controllers\Api\V1\Tracking\TrackingEventController;
use App\Http\Controllers\Api\V1\Tracking\TrackingEventDefinitionController;
use App\Http\Controllers\Api\V1\Types\TypeController;
use App\Http\Controllers\Api\V1\Types\TypeItemController;
use Illuminate\Support\Facades\Route;

/*
|--------------------------------------------------------------------------
| Ce qui se sert avant toute session
|--------------------------------------------------------------------------
|
| L'ecran de connexion existe pour des gens qui n'ont pas de jeton : tout ce
| qu'il affiche doit se servir sans en exiger un.
|
| **Le logo par defaut en fait partie.** C'est la marque que l'installation
| pose sur elle-meme, celle que voit deja tout organisme dans sa barre
| laterale ; la reserver aux comptes authentifies obligeait la page de
| connexion a se signer d'une icone generique. Seul le depot et le retrait
| exigent `platform_settings.update`, et ils restent derriere `auth:sanctum`.
|
| **La demande d'acces aussi**, par nature : elle est deposee par quelqu'un qui
| n'a pas encore de compte. Elle ne cree rien — ni compte, ni organisation, ni
| jeton —, et le debit est limite pour qu'un formulaire public ne devienne pas
| un robinet a courriels.
*/
Route::get('configuration', [ConfigurationController::class, 'show'])->name('configuration.show');
Route::get('configuration/logo', [ConfigurationController::class, 'showLogo'])->name('configuration.logo.show');
Route::get('mobile-app/releases', MobileAppReleaseController::class)->name('mobile-app.releases');

Route::post('access-requests', [AccessRequestController::class, 'store'])
    ->middleware('throttle:6,1')
    ->name('access-requests.store');

Route::prefix('auth')->name('auth.')->group(static function (): void {
    Route::post('register', [AuthController::class, 'register'])->name('register');
    Route::post('login', [AuthController::class, 'login'])->name('login');
    // Le debit est limite : ce formulaire declenche un envoi de courriel a une
    // adresse que l'appelant choisit, et rien d'autre ne l'en empeche.
    Route::post('forgot-password', [PasswordResetController::class, 'forgot'])
        ->middleware('throttle:6,1')
        ->name('password.email');
    Route::post('reset-password', [PasswordResetController::class, 'reset'])->name('password.reset');

    Route::middleware(['auth:sanctum', 'internal.token'])->group(static function (): void {
        Route::post('logout', [AuthController::class, 'logout'])->name('logout');
        Route::post('logout-all', [AuthController::class, 'logoutAll'])->name('logout-all');
        Route::get('me', [AuthController::class, 'me'])->name('me');
        Route::patch('profile', [ProfileController::class, 'update'])->name('profile');
        Route::patch('password', [ProfileController::class, 'updatePassword'])->name('password');
        Route::get('sessions', [SessionController::class, 'index'])->name('sessions');
        Route::delete('sessions/{tokenId}', [SessionController::class, 'destroy'])->name('sessions.revoke');
    });
});

/*
|--------------------------------------------------------------------------
| Portail client
|--------------------------------------------------------------------------
|
| Les routes qu'un client appelle lui-meme, avec sa cle API. Elles vivent a
| part, et c'est deliberе : les routes d'administration scopent par
| **organisation**, et y brancher une cle cliente lui donnerait les donnees de
| tous les clients du transporteur. Ici l'appartenance est une contrainte, pas
| un filtre.
|
| Le droit exige se declare sur chaque route. `client/me` n'en demande aucun :
| une cle sans permission doit pouvoir constater qu'elle n'en a pas.
|
*/
Route::prefix('client')->name('client.')->middleware('throttle:customer-api')->group(static function (): void {
    Route::middleware('customer-api')->group(static function (): void {
        Route::get('me', ClientIdentityController::class)->name('me');
    });

    Route::middleware('customer-api:orders.view')->group(static function (): void {
        Route::get('orders', [ClientOrderController::class, 'index'])->name('orders.index');
        Route::get('orders/{order}', [ClientOrderController::class, 'show'])->name('orders.show');
    });
    Route::post('orders', [ClientOrderImportController::class, 'store'])
        ->middleware('customer-api:orders.create')->name('orders.store');
});

Route::middleware(['auth:sanctum', 'internal.token'])->group(static function (): void {
    // Declarees avant la ressource : `{organization}` avalerait le segment.
    // Le logo se sert par ici et non sous /storage : un chemin devinable
    // donnerait celui d'un organisme a qui l'essaie.
    Route::get('organizations/{organization}/logo', [OrganizationLogoController::class, 'show'])->name('organizations.logo.show');
    Route::post('organizations/{organization}/logo', [OrganizationLogoController::class, 'store'])->name('organizations.logo.store');
    Route::delete('organizations/{organization}/logo', [OrganizationLogoController::class, 'destroy'])->name('organizations.logo.destroy');
    Route::apiResource('organizations', OrganizationController::class)->except(['create', 'edit']);

    // Les demandes d'acces : leur depot est public, leur examen ne l'est pas.
    // Hors du groupe `organization` — une demande n'en concerne aucune, elle en
    // fera naitre une.
    Route::get('access-requests', [AccessRequestController::class, 'index'])->name('access-requests.index');
    Route::post('access-requests/{accessRequest}/approve', [AccessRequestController::class, 'approve'])->name('access-requests.approve');
    Route::post('access-requests/{accessRequest}/reject', [AccessRequestController::class, 'reject'])->name('access-requests.reject');

    // La cloche du bandeau, hors du groupe `organization` : elle est rendue sur
    // chaque page, y compris pour un compte plateforme qui n'agit dans aucune
    // organisation. Exiger l'en-tete lui rendrait une erreur la ou la reponse
    // juste est « rien a signaler ».
    Route::get('notifications', [NotificationController::class, 'index'])->name('notifications.index');
    Route::post('notifications/read-all', [NotificationController::class, 'markAllAsRead'])->name('notifications.read-all');
    // Declaree apres `read-all` : `{orderCommunication}` avalerait le segment.
    Route::post('notifications/{orderCommunication}/read', [NotificationController::class, 'markAsRead'])->name('notifications.read');

    // La configuration de la plateforme, hors du groupe `organization` : elle
    // ne concerne aucune organisation en particulier, et exiger l'en-tete
    // interdirait l'acces a un compte plateforme, qui n'en a pas.
    //
    // Lire est ouvert a tout compte authentifie : la barre laterale de chacun
    // demande s'il y a un logo par defaut, et proteger cette question
    // obligerait a distribuer une permission plateforme pour afficher une
    // image de marque. Ecrire exige `platform_settings.update`.
    // Lire est desormais public — l'ecran de connexion en depend, et les deux
    // routes de lecture sont declarees en tete de fichier. Ecrire exige
    // `platform_settings.update`.
    Route::post('configuration/logo', [ConfigurationController::class, 'storeLogo'])->name('configuration.logo.store');
    Route::delete('configuration/logo', [ConfigurationController::class, 'destroyLogo'])->name('configuration.logo.destroy');

    // Le menu effectif se lit sans en-tete d'organisation : un compte
    // plateforme n'en a pas, et le resolveur choisit le catalogue d'apres la
    // portee du compte.
    Route::get('menu', [MenuController::class, 'index'])->name('menu.index');

    // Referentiel des statuts : commun a la plateforme, donc hors du groupe
    // `organization`. Tout membre le lit, seule la plateforme l'ecrit — c'est
    // `StatusPolicy` qui tranche, pas la presence de l'en-tete.
    Route::get('statuses/sources', [StatusController::class, 'sources'])->name('statuses.sources');
    // Le statut que chaque entite recoit a sa creation.
    Route::get('statuses/defaults', [StatusDefaultController::class, 'index'])->name('statuses.defaults.index');
    Route::put('statuses/defaults/{source}', [StatusDefaultController::class, 'update'])->name('statuses.defaults.update');
    // Ce qu'un statut entraine sur les entites voisines : colis, service, commande.
    Route::apiResource('status-propagations', StatusPropagationController::class)
        ->only(['index', 'store', 'update', 'destroy'])
        ->parameters(['status-propagations' => 'statusPropagation']);
    // Le cycle de vie se dessine ici : les transitions sont remplacees d'un
    // bloc, jamais arete par arete.
    Route::get('statuses/{status}/transitions', [StatusTransitionController::class, 'index'])->name('statuses.transitions.index');
    Route::put('statuses/{status}/transitions', [StatusTransitionController::class, 'sync'])->name('statuses.transitions.sync');
    Route::apiResource('statuses', StatusController::class)->except(['create', 'edit']);

    Route::middleware('organization')->group(static function (): void {
        Route::get('subscription', [SubscriptionController::class, 'show'])->name('subscription.show');
        Route::post('subscription', [SubscriptionController::class, 'store'])->name('subscription.store');
        Route::patch('subscription', [SubscriptionController::class, 'update'])->name('subscription.update');
        Route::delete('subscription', [SubscriptionController::class, 'destroy'])->name('subscription.destroy');
        Route::apiResource('agencies', AgencyController::class)->except(['create', 'edit']);
        Route::apiResource('agencies.depots', DepotController::class)->except(['create', 'edit']);
        Route::get('depots/{depot}/users', [DepotUserController::class, 'index'])->name('depots.users.index');
        Route::post('depots/{depot}/users', [DepotUserController::class, 'store'])->name('depots.users.store');
        Route::delete('depots/{depot}/users/{depotUser}', [DepotUserController::class, 'destroy'])->name('depots.users.destroy');
        Route::get('depots/{depot}/docks', [DepotDockController::class, 'index'])->name('depots.docks.index');
        Route::get('packages/{package}/barcodes', [PackageBarcodeController::class, 'index'])->name('packages.barcodes.index');
        Route::get('provisional-packages', [ProvisionalPackageController::class, 'index'])->name('provisional-packages.index');
        Route::get('label-prints', LabelPrintController::class)->name('label-prints.index');
        Route::post('provisional-packages/{provisional}/reconcile', [ProvisionalPackageController::class, 'reconcile'])->name('provisional-packages.reconcile');
        // Flux du dépôt (finalisation mobile) : retraits, transferts, inventaires et leur décision.
        Route::get('depot-pickups', [DepotFlowController::class, 'pickups'])->name('depot-pickups.index');
        Route::get('depot-transfers', [DepotFlowController::class, 'transfers'])->name('depot-transfers.index');
        Route::get('package-inventories', [DepotFlowController::class, 'inventories'])->name('package-inventories.index');
        Route::get('package-inventories/{inventory}', [DepotFlowController::class, 'inventory'])->name('package-inventories.show');
        Route::post('package-inventories/{inventory}/decide', [DepotFlowController::class, 'decide'])->name('package-inventories.decide');
        Route::post('packages/{package}/barcodes', [PackageBarcodeController::class, 'store'])->name('packages.barcodes.store');
        Route::post('packages/{package}/barcodes/{barcode}/deactivate', [PackageBarcodeController::class, 'deactivate'])->name('packages.barcodes.deactivate');
        Route::post('depots/{depot}/docks', [DepotDockController::class, 'store'])->name('depots.docks.store');
        Route::patch('depots/{depot}/docks/{dock}', [DepotDockController::class, 'update'])->name('depots.docks.update');

        // Réceptions (conception mobile) : créées par l'import, constatées ici.
        Route::get('receptions', [ReceptionController::class, 'index'])->name('receptions.index');
        Route::get('receptions/damage-causes', [ReceptionController::class, 'damageCauses'])->name('receptions.damage-causes');
        Route::get('receptions/{reception}', [ReceptionController::class, 'show'])->name('receptions.show');
        Route::post('receptions/{reception}/close', [ReceptionController::class, 'close'])->name('receptions.close');
        Route::post('receptions/{reception}/reopen', [ReceptionController::class, 'reopen'])->name('receptions.reopen');
        Route::get('receptions/{reception}/packages', [ReceptionPackageController::class, 'index'])->name('receptions.packages.index');
        Route::post('receptions/{reception}/packages/check', [ReceptionPackageController::class, 'check'])->name('receptions.packages.check');
        Route::post('receptions/{reception}/packages/{receptionPackage}/photos', [ReceptionPackageController::class, 'photo'])->name('receptions.packages.photos');
        // Colis inconnus signalés au dépôt : traités ici, jamais créés par le scan.
        Route::get('receptions/{reception}/exceptions', [ReceptionExceptionController::class, 'index'])->name('receptions.exceptions.index');
        Route::post('receptions/{reception}/exceptions/{exception}/resolve', [ReceptionExceptionController::class, 'resolve'])->name('receptions.exceptions.resolve');
        // Créations exceptionnelles (écart 4) : hors import, chacune son droit, motivées et auditées.
        Route::post('receptions/exceptional', [ExceptionalCreationController::class, 'storeReception'])->name('receptions.exceptional.store');
        Route::get('receptions/{reception}/exceptional-creations', [ExceptionalCreationController::class, 'index'])->name('receptions.exceptional-creations.index');
        Route::post('receptions/{reception}/exceptional-packages', [ExceptionalCreationController::class, 'storePackage'])->name('receptions.exceptional-packages.store');
        Route::post('receptions/{reception}/exceptional-links', [ExceptionalCreationController::class, 'storeLink'])->name('receptions.exceptional-links.store');
        Route::patch('customers/{customer}/status', [CustomerController::class, 'updateStatus'])->name('customers.status');
        // Le portail du client : le transporteur y invite le premier compte.
        Route::get('customers/{customer}/portal-users', [CustomerPortalUserController::class, 'index'])->name('customers.portal-users.index');
        Route::post('customers/{customer}/portal-users/invite', [CustomerPortalUserController::class, 'invite'])->name('customers.portal-users.invite');
        Route::post('customers/{customer}/portal-users/{member}/resend-invitation', [CustomerPortalUserController::class, 'resendInvitation'])->name('customers.portal-users.resend-invitation');
        Route::apiResource('customers', CustomerController::class)->except(['create', 'edit']);
        Route::apiResource('customers.sites', CustomerSiteController::class)->except(['create', 'edit']);
        Route::apiResource('customers.catalogs', CustomerCatalogController::class)->except(['create', 'edit']);
        Route::apiResource('customers.catalogs.items', CustomerCatalogItemController::class)
            ->parameters(['items' => 'item'])
            ->except(['create', 'edit']);
        Route::get('addresses/{address}/links', [AddressLinkController::class, 'index'])->name('addresses.links.index');
        Route::post('addresses/{address}/links', [AddressLinkController::class, 'store'])->name('addresses.links.store');
        Route::delete('addresses/{address}/links/{link}', [AddressLinkController::class, 'destroy'])->name('addresses.links.destroy');
        Route::get('addresses/{address}/contacts', [AddressContactController::class, 'index'])->name('addresses.contacts.index');
        Route::post('addresses/{address}/contacts', [AddressContactController::class, 'store'])->name('addresses.contacts.store');
        Route::delete('addresses/{address}/contacts/{addressContact}', [AddressContactController::class, 'destroy'])->name('addresses.contacts.destroy');
        Route::get('addresses/{address}/validate', AddressValidationController::class)->name('addresses.validate');
        Route::apiResource('addresses', AddressController::class)->except(['create', 'edit']);
        Route::get('contacts/{contact}/links', [ContactLinkController::class, 'index'])->name('contacts.links.index');
        Route::post('contacts/{contact}/links', [ContactLinkController::class, 'store'])->name('contacts.links.store');
        Route::delete('contacts/{contact}/links/{link}', [ContactLinkController::class, 'destroy'])->name('contacts.links.destroy');
        Route::apiResource('contacts', ContactController::class)->except(['create', 'edit']);
        Route::get('documents/{document}/download', [DocumentController::class, 'download'])->name('documents.download');
        Route::get('documents/{document}/links', [DocumentLinkController::class, 'index'])->name('documents.links.index');
        Route::post('documents/{document}/links', [DocumentLinkController::class, 'store'])->name('documents.links.store');
        Route::delete('documents/{document}/links/{link}', [DocumentLinkController::class, 'destroy'])->name('documents.links.destroy');
        Route::apiResource('documents', DocumentController::class)->only(['index', 'store', 'show', 'destroy']);
        Route::get('audit-logs', [AuditLogController::class, 'index'])->name('audit-logs.index');
        Route::get('permissions', [PermissionController::class, 'index'])->name('permissions.index');
        Route::get('permissions/{permission}', [PermissionController::class, 'show'])->name('permissions.show');
        // Le tableau de bord est toujours porte par une organisation : les
        // chiffres qu'il agrege en viennent tous. Il vit donc dans ce groupe,
        // contrairement au menu, qu'un compte plateforme lit aussi.
        // `dashboard/widgets` est declaree avant `dashboard` par habitude de
        // lecture ; les deux chemins sont distincts, aucun n'avale l'autre.
        Route::get('dashboard/widgets', [DashboardWidgetController::class, 'index'])->name('dashboard.widgets.index');
        Route::get('dashboard', [DashboardController::class, 'index'])->name('dashboard.index');

        // Declarees avant la ressource : `{role}` avalerait le segment `menu`.
        // C'est ici, et nulle part ailleurs, que le menu se regle.
        Route::get('roles/{role}/menu', [RoleMenuController::class, 'index'])->name('roles.menu.index');
        Route::patch('roles/{role}/menu', [RoleMenuController::class, 'update'])->name('roles.menu.update');
        // Un groupe n'ouvre rien : ni route, ni permission. C'est ce qui permet
        // d'en creer, la ou le reste du catalogue reste en code.
        Route::post('roles/{role}/menu/groups', [RoleMenuGroupController::class, 'store'])->name('roles.menu.groups.store');
        Route::delete('roles/{role}/menu/groups/{code}', [RoleMenuGroupController::class, 'destroy'])->name('roles.menu.groups.destroy');
        // Meme precaution que pour le menu, et meme endroit unique de reglage.
        // `PUT` remplace la selection entiere : ce qui n'est pas envoye n'est
        // pas conserve, c'est ainsi qu'on decoche. `DELETE` rend le role aux
        // defauts du catalogue, ce qu'une liste vide ne dirait pas — elle dit
        // « aucun widget ».
        Route::get('roles/{role}/dashboard', [RoleDashboardController::class, 'index'])->name('roles.dashboard.index');
        Route::put('roles/{role}/dashboard', [RoleDashboardController::class, 'update'])->name('roles.dashboard.update');
        Route::delete('roles/{role}/dashboard', [RoleDashboardController::class, 'destroy'])->name('roles.dashboard.destroy');
        Route::apiResource('roles', RoleController::class)->except(['create', 'edit']);
        Route::apiResource('users', UserController::class)->except(['create', 'edit']);
        // Rendre l'acces a un membre : le lien par courriel d'abord, le mot de
        // passe pose pour les comptes qui ne relevent pas de boite. Declarees
        // avant la ressource, sinon `{organizationUser}` avalerait le segment.
        Route::post('organization-users/{organizationUser}/password-reset-link', [MemberPasswordController::class, 'sendLink'])->name('organization-users.password-link');
        Route::put('organization-users/{organizationUser}/password', [MemberPasswordController::class, 'set'])->name('organization-users.password');
        Route::apiResource('organization-users', OrganizationUserController::class)->except(['create', 'edit']);
        // Le portail du fournisseur : le transporteur, et lui seul, en gère
        // les accès. Le membre est cherché dans le fournisseur de l'URL.
        Route::get('providers/{provider}/portal-roles', [ProviderPortalUserController::class, 'roles'])->name('providers.portal-roles');
        Route::prefix('providers/{provider}/portal-users')->name('providers.portal-users.')->group(static function (): void {
            Route::get('/', [ProviderPortalUserController::class, 'index'])->name('index');
            Route::post('invite', [ProviderPortalUserController::class, 'invite'])->name('invite');
            Route::patch('{providerUser}', [ProviderPortalUserController::class, 'update'])->name('update');
            Route::post('{providerUser}/disable', [ProviderPortalUserController::class, 'disable'])->name('disable');
            Route::post('{providerUser}/enable', [ProviderPortalUserController::class, 'enable'])->name('enable');
            Route::post('{providerUser}/resend-invitation', [ProviderPortalUserController::class, 'resendInvitation'])->name('resend');
        });
        Route::apiResource('providers', ProviderController::class)->except(['create', 'edit']);
        // Les temps declares par le chauffeur (service, pauses, attentes) : liste et resume par jour,
        // creation et correction motivees et auditees.
        Route::get('drivers/{driver}/activities', [DriverActivityController::class, 'index'])->name('drivers.activities.index');
        Route::post('drivers/{driver}/activities', [DriverActivityController::class, 'store'])->name('drivers.activities.store');
        Route::patch('driver-activities/{driverActivity}', [DriverActivityController::class, 'update'])->name('driver-activities.update');
        // L'ecran des temps : toute l'organisation, ses reglages, et l'historique d'une activite.
        Route::get('driver-activities', [DriverTimesController::class, 'index'])->name('driver-activities.index');
        Route::get('driver-activities/settings', [DriverTimesController::class, 'settings'])->name('driver-activities.settings');
        Route::get('driver-activities/{driverActivity}/history', [DriverTimesController::class, 'history'])->name('driver-activities.history');
        Route::apiResource('drivers', DriverController::class)->except(['create', 'edit']);
        Route::apiResource('teams', TeamController::class)->except(['create', 'edit']);
        Route::apiResource('vehicles', VehicleController::class)->except(['create', 'edit']);
        Route::apiResource('trailers', TrailerController::class)->except(['create', 'edit']);
        Route::apiResource('handling-equipment', HandlingEquipmentController::class)->parameters(['handling-equipment' => 'handling_equipment'])->except(['create', 'edit']);
        Route::apiResource('measurement-units', MeasurementUnitController::class)->except(['create', 'edit']);
        Route::get('resources/{resourceType}/{resourceId}/capacities', [ResourceCapacityController::class, 'index'])->name('resources.capacities.index');
        Route::post('resources/{resourceType}/{resourceId}/capacities', [ResourceCapacityController::class, 'store'])->name('resources.capacities.store');
        Route::patch('resource-capacities/{resourceCapacity}', [ResourceCapacityController::class, 'update'])->name('resource-capacities.update');
        Route::delete('resource-capacities/{resourceCapacity}', [ResourceCapacityController::class, 'destroy'])->name('resource-capacities.destroy');
        Route::get('resources/{resourceType}/{resourceId}/history', [ResourceHistoryController::class, 'show'])->name('resources.history.show');
        Route::get('resources/{resourceType}/{resourceId}/costs', [ResourceCostController::class, 'index'])->name('resources.costs.index');
        Route::post('resources/{resourceType}/{resourceId}/costs', [ResourceCostController::class, 'store'])->name('resources.costs.store');
        Route::patch('resource-costs/{resourceCost}', [ResourceCostController::class, 'update'])->name('resource-costs.update');
        Route::delete('resource-costs/{resourceCost}', [ResourceCostController::class, 'destroy'])->name('resource-costs.destroy');
        Route::get('resources/{resourceType}/{resourceId}/work-schedule', [WorkScheduleController::class, 'show'])->name('resources.work-schedule.show');
        Route::put('resources/{resourceType}/{resourceId}/work-schedule', [WorkScheduleController::class, 'update'])->name('resources.work-schedule.update');
        Route::get('resources/{resourceType}/{resourceId}/unavailabilities', [UnavailabilityController::class, 'index'])->name('resources.unavailabilities.index');
        Route::post('resources/{resourceType}/{resourceId}/unavailabilities', [UnavailabilityController::class, 'store'])->name('resources.unavailabilities.store');
        Route::patch('resource-unavailabilities/{resourceUnavailability}', [UnavailabilityController::class, 'update'])->name('resource-unavailabilities.update');
        Route::post('resource-unavailabilities/{resourceUnavailability}/cancel', [UnavailabilityController::class, 'cancel'])->name('resource-unavailabilities.cancel');
        Route::apiResource('qualifications', QualificationController::class)->except(['create', 'edit']);
        Route::get('resources/{resourceType}/{resourceId}/qualifications', [ResourceQualificationController::class, 'index'])->name('resources.qualifications.index');
        Route::post('resources/{resourceType}/{resourceId}/qualifications', [ResourceQualificationController::class, 'store'])->name('resources.qualifications.store');
        Route::patch('resource-qualifications/{resourceQualification}', [ResourceQualificationController::class, 'update'])->name('resource-qualifications.update');
        Route::delete('resource-qualifications/{resourceQualification}', [ResourceQualificationController::class, 'destroy'])->name('resource-qualifications.destroy');
        Route::apiResource('services', ServiceController::class)->except(['create', 'edit']);
        Route::put('services/{service}/requirements', [ServiceRequirementController::class, 'update'])->name('services.requirements.update');
        // Les referentiels de type tiennent en deux routes : la source, puis
        // ses valeurs. Un referentiel ajoute par l'organisme est servi sans
        // qu'une ligne soit ecrite ici.
        Route::apiResource('types', TypeController::class)->except(['create', 'edit']);
        Route::apiResource('type-items', TypeItemController::class)
            ->parameters(['type-items' => 'typeItem'])
            ->except(['create', 'edit']);
        Route::patch('orders/{order}/services/{orderService}/status', [OrderServiceController::class, 'updateStatus'])->name('orders.services.status');
        // Le bon de livraison d'un service : ses modeles applicables, son
        // apercu, puis son PDF. Elles precedent l'apiResource des services
        // pour qu'aucune ne soit captee comme un identifiant.
        Route::get('orders/{order}/services/{orderService}/delivery-note/templates', [OrderServiceDeliveryNoteController::class, 'templates'])->name('orders.services.delivery-note.templates');
        Route::get('orders/{order}/services/{orderService}/delivery-note', [OrderServiceDeliveryNoteController::class, 'show'])->name('orders.services.delivery-note.show');
        Route::post('orders/{order}/services/{orderService}/delivery-note', [OrderServiceDeliveryNoteController::class, 'store'])->name('orders.services.delivery-note.store');
        Route::get('orders/{order}/services/{orderService}/contacts', [OrderServiceContactController::class, 'index'])->name('orders.services.contacts.index');
        Route::post('orders/{order}/services/{orderService}/contacts', [OrderServiceContactController::class, 'store'])->name('orders.services.contacts.store');
        Route::patch('orders/{order}/services/{orderService}/contacts/{contact}', [OrderServiceContactController::class, 'update'])->name('orders.services.contacts.update');
        Route::delete('orders/{order}/services/{orderService}/contacts/{contact}', [OrderServiceContactController::class, 'destroy'])->name('orders.services.contacts.destroy');
        // Colis pris en charge par un service : la relation OrderServicePackage
        // du diagramme, jusqu'ici creee a la seule creation de la commande.
        Route::get('orders/{order}/services/{orderService}/packages', [OrderServicePackageController::class, 'index'])->name('orders.services.packages.index');
        Route::post('orders/{order}/services/{orderService}/packages', [OrderServicePackageController::class, 'store'])->name('orders.services.packages.store');
        Route::patch('orders/{order}/services/{orderService}/packages/{servicePackage}', [OrderServicePackageController::class, 'update'])->name('orders.services.packages.update');
        Route::delete('orders/{order}/services/{orderService}/packages/{servicePackage}', [OrderServicePackageController::class, 'destroy'])->name('orders.services.packages.destroy');
        Route::apiResource('orders.services', OrderServiceController::class)
            ->parameters(['services' => 'orderService'])
            ->except(['create', 'edit']);
        Route::get('orders/{order}/packages/tree', [PackageController::class, 'tree'])->name('orders.packages.tree');
        Route::post('orders/{order}/packages/{package}/lines', [PackageLineController::class, 'store'])->name('orders.packages.lines.store');
        Route::patch('orders/{order}/packages/{package}/lines/{line}', [PackageLineController::class, 'update'])->name('orders.packages.lines.update');
        Route::delete('orders/{order}/packages/{package}/lines/{line}', [PackageLineController::class, 'destroy'])->name('orders.packages.lines.destroy');
        Route::apiResource('orders.packages', PackageController::class)->except(['create', 'edit']);
        // Colis introuvables et anomalies : recherche, historique, enquete, colis retrouve, regularisation.
        Route::get('mobile-devices', [MobileDeviceController::class, 'index'])->name('mobile-devices.index');
        Route::post('mobile-devices/{mobileDevice}/revoke', [MobileDeviceController::class, 'revoke'])->name('mobile-devices.revoke');
        Route::get('package-anomalies', [PackageAnomalyController::class, 'index'])->name('package-anomalies.index');
        Route::post('package-anomalies', [PackageAnomalyActionController::class, 'store'])->name('package-anomalies.store');
        Route::get('package-anomalies/settings', [PackageAnomalyController::class, 'settings'])->name('package-anomalies.settings');
        Route::get('package-anomalies/packages', [PackageAnomalyController::class, 'packages'])->name('package-anomalies.packages');
        Route::get('package-anomalies/{packageAnomaly}', [PackageAnomalyController::class, 'show'])->name('package-anomalies.show');
        Route::get('package-anomalies/{packageAnomaly}/locations', [PackageAnomalyController::class, 'locations'])->name('package-anomalies.locations');
        Route::post('package-anomalies/{packageAnomaly}/notes', [PackageAnomalyActionController::class, 'note'])->name('package-anomalies.notes');
        Route::post('package-anomalies/{packageAnomaly}/found', [PackageAnomalyActionController::class, 'found'])->name('package-anomalies.found');
        Route::post('package-anomalies/{packageAnomaly}/regularize', [PackageAnomalyActionController::class, 'regularize'])->name('package-anomalies.regularize');
        Route::post('package-anomalies/{packageAnomaly}/reintegrate', [PackageAnomalyActionController::class, 'reintegrate'])->name('package-anomalies.reintegrate');
        Route::post('orders/{order}/duplicate', [OrderController::class, 'duplicate'])->name('orders.duplicate');
        Route::patch('orders/{order}/status', [OrderController::class, 'updateStatus'])->name('orders.status');
        Route::get('orders/{order}/history', [OrderHistoryController::class, 'index'])->name('orders.history');
        // Apercu de la sortie de stock : consulte avant de confirmer, pour
        // faire choisir un emplacement quand la ligne en a plusieurs.
        // Positions du vehicule : le jeton du fournisseur reste au serveur.
        Route::get('orders/{order}/positions', OrderPositionController::class)->name('orders.positions');
        Route::get('orders/{order}/stock-plan', OrderStockPlanController::class)->name('orders.stock-plan');
        Route::get('orders/{order}/documents', [OrderDocumentController::class, 'index'])->name('orders.documents.index');
        Route::post('orders/{order}/documents', [OrderDocumentController::class, 'store'])->name('orders.documents.store');
        Route::apiResource('orders.lines', OrderLineController::class)
            ->parameters(['lines' => 'line'])
            ->except(['create', 'edit']);
        Route::apiResource('orders', OrderController::class)->except(['create', 'edit']);

        // Planification — les routes `reorder` precedent les apiResource pour
        // qu'aucune ne soit captee comme un identifiant.
        Route::post('tours/{tour}/stops/reorder', [TourStopController::class, 'reorder'])->name('tours.stops.reorder');
        Route::post('tours/{tour}/stops/{tourStop}/services/reorder', [TourStopServiceController::class, 'reorder'])->name('tours.stops.services.reorder');
        Route::post('tours/{tour}/periods/reorder', [TourPeriodController::class, 'reorder'])->name('tours.periods.reorder');

        Route::apiResource('tours.stops.services', TourStopServiceController::class)
            ->parameters(['stops' => 'tourStop', 'services' => 'tourStopService'])
            ->except(['create', 'edit']);
        Route::apiResource('tours.stops', TourStopController::class)
            ->parameters(['stops' => 'tourStop'])
            ->except(['create', 'edit']);
        Route::apiResource('tours.periods.assignments', TourPeriodAssignmentController::class)
            ->parameters(['periods' => 'tourPeriod', 'assignments' => 'assignment'])
            ->except(['create', 'edit']);
        Route::apiResource('tours.periods', TourPeriodController::class)
            ->parameters(['periods' => 'tourPeriod'])
            ->except(['create', 'edit']);
        // Validation et annulation d'un brouillon : le referentiel dit quels
        // passages existent, l'action les applique dans une transaction.
        // Ce qui attend d'etre planifie : une lecture des commandes, pas une
        // table de plus a tenir a jour.
        Route::get('planning/pool', [PlanningPoolController::class, 'index'])->name('planning.pool');
        Route::get('planning/resource-availability', [ResourceAvailabilityController::class, 'index'])->name('planning.resource-availability');
        Route::post('tours/{tour}/trailers', [TourTrailerController::class, 'store'])->name('tours.trailers.store');
        Route::delete('tours/{tour}/trailers/{trailer}', [TourTrailerController::class, 'destroy'])->name('tours.trailers.destroy');
        Route::post('tours/{tour}/handling-equipment', [TourHandlingEquipmentController::class, 'store'])->name('tours.handling-equipment.store');
        Route::delete('tours/{tour}/handling-equipment/{handlingEquipment}', [TourHandlingEquipmentController::class, 'destroy'])->name('tours.handling-equipment.destroy');
        Route::post('tours/{tour}/crew', [TourCrewController::class, 'store'])->name('tours.crew.store');
        Route::delete('tours/{tour}/crew/{driver}', [TourCrewController::class, 'destroy'])->name('tours.crew.destroy');
        Route::post('tours/{tour}/assign-team', [TourCrewController::class, 'assignTeam'])->name('tours.assign-team');
        Route::post('tours/{tour}/status', [TourStatusController::class, 'changeStatus'])->name('tours.status');
        // Glisser une commande ou des services : un seul appel, une transaction.
        Route::post('tours/{tour}/plan', [TourPlanningController::class, 'plan'])->name('tours.plan');
        Route::post('tours/{tour}/unplan', [TourPlanningController::class, 'unplan'])->name('tours.unplan');
        Route::post('tours/{tour}/reserve', [TourPlanningController::class, 'reserve'])->name('tours.reserve');
        Route::post('tours/{tour}/release', [TourPlanningController::class, 'release'])->name('tours.release');
        Route::get('tours/{tour}/cost-estimate', [TourCostController::class, 'show'])->name('tours.cost-estimate');
        Route::get('tours/{tour}/route-geometry', [TourRouteController::class, 'routeGeometry'])->name('tours.route-geometry');
        // Horaire estimé (ETA) et optimisation de l'ordre : docs/planning/tomtom-integration.md.
        Route::get('tours/{tour}/route-estimate', [TourRouteEstimateController::class, 'show'])->name('tours.route-estimate');
        Route::post('tours/{tour}/route-estimate/recalculate', [TourRouteEstimateController::class, 'recalculate'])->name('tours.route-estimate.recalculate');
        Route::post('tours/{tour}/optimization-proposals', [TourOptimizationController::class, 'propose'])->name('tours.optimization-proposals.store');
        Route::post('tours/{tour}/optimization-proposals/{proposal}/accept', [TourOptimizationController::class, 'acceptForTour'])->name('tours.optimization-proposals.accept');
        Route::post('optimization-proposals/{proposal}/accept', [TourOptimizationController::class, 'accept'])->name('optimization-proposals.accept');
        Route::apiResource('tours', TourController::class)->except(['create', 'edit']);

        // Suivi — pas de PATCH ni de DELETE : un evenement est historique.
        Route::get('orders/{order}/tracking-events', [TrackingEventController::class, 'byOrder'])->name('orders.tracking-events');
        Route::get('orders/{order}/services/{orderService}/tracking-events', [TrackingEventController::class, 'byOrderService'])->name('orders.services.tracking-events');
        Route::get('tours/{tour}/tracking-events', [TrackingEventController::class, 'byTour'])->name('tours.tracking-events');
        Route::get('tours/{tour}/stops/{tourStop}/tracking-events', [TrackingEventController::class, 'byTourStop'])->name('tours.stops.tracking-events');
        Route::get('tracking-events', [TrackingEventController::class, 'index'])->name('tracking-events.index');
        Route::post('tracking-events', [TrackingEventController::class, 'store'])->name('tracking-events.store');
        Route::get('tracking-events/{trackingEvent}', [TrackingEventController::class, 'show'])->name('tracking-events.show');

        // Preuves de livraison — historiques elles aussi.
        Route::get('orders/{order}/proofs-of-delivery', [ProofOfDeliveryController::class, 'byOrder'])->name('orders.proofs-of-delivery.index');
        Route::post('orders/{order}/proofs-of-delivery', [ProofOfDeliveryController::class, 'storeForOrder'])->name('orders.proofs-of-delivery.store');
        Route::get('proofs-of-delivery', [ProofOfDeliveryController::class, 'index'])->name('proofs-of-delivery.index');
        Route::post('proofs-of-delivery', [ProofOfDeliveryController::class, 'store'])->name('proofs-of-delivery.store');
        Route::get('proofs-of-delivery/{proofOfDelivery}', [ProofOfDeliveryController::class, 'show'])->name('proofs-of-delivery.show');

        // Reclamations
        Route::get('customers/{customer}/claims', [ClaimController::class, 'byCustomer'])->name('customers.claims.index');
        Route::post('customers/{customer}/claims', [ClaimController::class, 'storeForCustomer'])->name('customers.claims.store');
        Route::get('orders/{order}/claims', [ClaimController::class, 'byOrder'])->name('orders.claims');
        Route::get('tours/{tour}/claims', [ClaimController::class, 'byTour'])->name('tours.claims');
        Route::apiResource('claims', ClaimController::class)->except(['create', 'edit']);

        // Facturation client
        Route::apiResource('invoices.lines', InvoiceLineController::class)
            ->parameters(['lines' => 'line'])
            ->except(['create', 'edit']);
        // Les selecteurs de prestations : ce qui reste a facturer chez un
        // client, ce qui reste a regler a un fournisseur. Le serveur decide de
        // l'eligibilite — le §42 refuse que l'ecran en juge seul.
        Route::get('customers/{customer}/billable-services/suggestions', [BillableServiceController::class, 'suggestions'])
            ->name('customers.billable-services.suggestions');
        Route::get('customers/{customer}/billable-services', [BillableServiceController::class, 'index'])
            ->name('customers.billable-services');
        Route::get('providers/{provider}/settleable-services', [SettleableServiceController::class, 'index'])
            ->name('providers.settleable-services');

        // La cloture est une action metier, pas une mutation du CRUD : elle
        // fige la facture et declenche son envoi. Le §24 refuse un `/send`
        // generique — l'envoi suit la cloture, il ne se commande pas.
        // Le recalcul : voir l'ecart, puis l'appliquer. Deux gestes distincts,
        // le §169AM refusant qu'une facture bouge en silence.
        Route::get('invoices/{invoice}/repricing', [InvoiceRepricingController::class, 'show'])
            ->name('invoices.repricing.show');
        Route::post('invoices/{invoice}/reprice', [InvoiceRepricingController::class, 'store'])
            ->name('invoices.reprice');
        Route::get('invoices/{invoice}/document', [InvoiceDocumentController::class, 'show'])->name('invoices.document.show');
        Route::get('invoices/{invoice}/closure', [InvoiceClosureController::class, 'show'])->name('invoices.closure.show');
        Route::post('invoices/{invoice}/close', [InvoiceClosureController::class, 'store'])->name('invoices.close');
        Route::apiResource('invoices', InvoiceController::class)->except(['create', 'edit']);

        // Tarification. La validation de formule precede la ressource :
        // `pricing/formulas/validate` ne doit pas etre lu comme un identifiant
        // de bareme.
        // Le catalogue des variables : lu par tout organisme, ecrit par la
        // seule plateforme. `sources` precede la ressource pour ne pas etre lu
        // comme un identifiant.
        Route::get('pricing-variables/sources', [PricingVariableController::class, 'sources'])
            ->name('pricing-variables.sources');
        Route::apiResource('pricing-variables', PricingVariableController::class)
            ->parameters(['pricing-variables' => 'pricingVariable'])
            ->except(['create', 'edit', 'show']);

        Route::post('pricing/formulas/validate', [FormulaController::class, 'validateFormula'])
            ->name('pricing.formulas.validate');
        // La prefacturation : ce qui reste a facturer, et ce que le bareme
        // donnerait. Le calcul n'y est pas enregistre.
        Route::get('pricing/prebilling', [PrebillingController::class, 'index'])
            ->name('pricing.prebilling');
        Route::apiResource('price-lists', PriceListController::class)
            ->parameters(['price-lists' => 'priceList'])
            ->except(['create', 'edit']);

        // Regles et matrices vivent sous leur bareme : hors de lui, elles ne
        // s'appliquent a personne.
        Route::post('price-lists/{priceList}/rules', [PriceRuleController::class, 'store'])
            ->name('price-lists.rules.store');
        Route::patch('price-rules/{priceRule}', [PriceRuleController::class, 'update'])
            ->name('price-rules.update');
        Route::delete('price-rules/{priceRule}', [PriceRuleController::class, 'destroy'])
            ->name('price-rules.destroy');

        Route::post('price-lists/{priceList}/matrices', [PriceMatrixController::class, 'store'])
            ->name('price-lists.matrices.store');
        Route::patch('price-matrices/{priceMatrix}', [PriceMatrixController::class, 'update'])
            ->name('price-matrices.update');
        Route::delete('price-matrices/{priceMatrix}', [PriceMatrixController::class, 'destroy'])
            ->name('price-matrices.destroy');

        // Decomptes fournisseurs
        Route::get('providers/{provider}/settlements', [ProviderSettlementController::class, 'byProvider'])->name('providers.settlements.index');
        Route::post('providers/{provider}/settlements', [ProviderSettlementController::class, 'storeForProvider'])->name('providers.settlements.store');
        Route::apiResource('provider-settlements.lines', ProviderSettlementLineController::class)
            ->parameters(['provider-settlements' => 'providerSettlement', 'lines' => 'line'])
            ->except(['create', 'edit']);
        Route::apiResource('provider-settlements', ProviderSettlementController::class)
            ->parameters(['provider-settlements' => 'providerSettlement'])
            ->except(['create', 'edit']);

        // Le parcours client : quels statuts deviennent des etapes visibles.
        Route::apiResource('tracking-event-definitions', TrackingEventDefinitionController::class)
            ->parameters(['tracking-event-definitions' => 'trackingEventDefinition'])
            ->except(['create', 'edit']);

        // Les API externes appelees par l'organisme, sens inverse de
        // customer-api-configurations ou le client nous appelle.
        Route::apiResource('api-configurations', OrganizationApiConfigurationController::class)
            ->parameters(['api-configurations' => 'apiConfiguration'])
            ->except(['create', 'edit']);

        // La boite d'envoi de l'organisation. Ressource unique et non liste :
        // une organisation n'a qu'une identite d'expedition, et en autoriser
        // deux poserait la question de savoir laquelle repond.
        Route::get('mail-configuration', [OrganizationMailConfigurationController::class, 'show'])->name('mail-configuration.show');
        Route::put('mail-configuration', [OrganizationMailConfigurationController::class, 'update'])->name('mail-configuration.update');
        Route::delete('mail-configuration', [OrganizationMailConfigurationController::class, 'destroy'])->name('mail-configuration.destroy');
        // L'essai avant la premiere facture : un port ferme ou un mot de passe
        // perime echouent sinon au fond d'une file, sans que personne ne voie
        // rien avant qu'un client ne reclame son courrier.
        Route::post('mail-configuration/test', [OrganizationMailConfigurationController::class, 'test'])->name('mail-configuration.test');

        // Stock client
        Route::get('customers/{customer}/stock-items', [StockItemController::class, 'byCustomer'])->name('customers.stock-items.index');
        Route::post('customers/{customer}/stock-items', [StockItemController::class, 'storeForCustomer'])->name('customers.stock-items.store');
        Route::get('customers/{customer}/stock-balances', [StockBalanceController::class, 'byCustomer'])->name('customers.stock-balances.index');
        Route::apiResource('stock-items', StockItemController::class)
            ->parameters(['stock-items' => 'stockItem'])
            ->except(['create', 'edit']);
        // `tree` precede `{stockLocation}`, sinon elle serait captee comme un
        // identifiant.
        Route::get('stock-locations/tree', [StockLocationController::class, 'tree'])->name('stock-locations.tree');
        Route::apiResource('stock-locations', StockLocationController::class)
            ->parameters(['stock-locations' => 'stockLocation'])
            ->except(['create', 'edit']);
        Route::get('stock-balances', [StockBalanceController::class, 'index'])->name('stock-balances.index');
        Route::get('stock-balances/{stockBalance}', [StockBalanceController::class, 'show'])->name('stock-balances.show');
        Route::apiResource('stock-movements', StockMovementController::class)
            ->parameters(['stock-movements' => 'stockMovement'])
            ->only(['index', 'store', 'show']);
        Route::post('stock-reservations/{stockReservation}/release', [StockReservationController::class, 'release'])->name('stock-reservations.release');
        Route::apiResource('stock-reservations', StockReservationController::class)
            ->parameters(['stock-reservations' => 'stockReservation'])
            ->only(['index', 'store', 'show', 'update']);
        // Demandes de correction du portail client : lues et tranchees ici,
        // jamais creees ni modifiees — une demande nait chez le client.
        Route::get('customers/{customer}/stock-adjustment-requests', [StockAdjustmentRequestController::class, 'byCustomer'])->name('customers.stock-adjustment-requests.index');
        Route::get('stock-adjustment-requests', [StockAdjustmentRequestController::class, 'index'])->name('stock-adjustment-requests.index');
        Route::get('stock-adjustment-requests/{stockAdjustmentRequest}', [StockAdjustmentRequestController::class, 'show'])->name('stock-adjustment-requests.show');
        Route::post('stock-adjustment-requests/{stockAdjustmentRequest}/approve', [StockAdjustmentRequestController::class, 'approve'])->name('stock-adjustment-requests.approve');
        Route::post('stock-adjustment-requests/{stockAdjustmentRequest}/reject', [StockAdjustmentRequestController::class, 'reject'])->name('stock-adjustment-requests.reject');

        // Integrations clients
        Route::get('customers/{customer}/import-configurations', [ImportConfigurationController::class, 'byCustomer'])->name('customers.import-configurations.index');
        Route::post('customers/{customer}/import-configurations', [ImportConfigurationController::class, 'storeForCustomer'])->name('customers.import-configurations.store');
        Route::get('customers/{customer}/api-configurations', [ApiConfigurationController::class, 'byCustomer'])->name('customers.api-configurations.index');
        Route::post('customers/{customer}/api-configurations', [ApiConfigurationController::class, 'storeForCustomer'])->name('customers.api-configurations.store');
        Route::get('customers/{customer}/export-configurations', [ExportConfigurationController::class, 'byCustomer'])->name('customers.export-configurations.index');
        Route::post('customers/{customer}/export-configurations', [ExportConfigurationController::class, 'storeForCustomer'])->name('customers.export-configurations.store');

        // Eprouver une correspondance sur un vrai fichier, sans rien creer.
        // Precede l'apiResource, sinon `{configuration}/preview` serait lu
        // comme un identifiant.
        Route::post('customer-import-configurations/{configuration}/preview', ImportPreviewController::class)->name('customer-import-configurations.preview');
        // Importer reellement : meme lecture, meme interpreteur, mais les
        // commandes sont ecrites. Tout ou rien, dans une transaction.
        Route::post('customer-import-configurations/{configuration}/import', ImportOrdersController::class)->name('customer-import-configurations.import');
        // Phase 6 portail : champs cibles tenus par le backend, connexion
        // (état, pull REST, test sans import), passe manuelle en file.
        Route::get('customer-import-configurations/target-fields', [ImportConnectionController::class, 'targetFields'])->name('customer-import-configurations.target-fields');
        Route::get('customer-import-configurations/{configuration}/connection', [ImportConnectionController::class, 'show'])->name('customer-import-configurations.connection.show');
        Route::put('customer-import-configurations/{configuration}/connection', [ImportConnectionController::class, 'update'])->name('customer-import-configurations.connection.update');
        Route::post('customer-import-configurations/{configuration}/connection/test', [ImportConnectionController::class, 'test'])->name('customer-import-configurations.connection.test');
        Route::post('customer-import-configurations/{configuration}/run', [ImportConnectionController::class, 'run'])->name('customer-import-configurations.run');
        // Historique des exécutions (décision Phase 6 levée le 2026-10-10).
        Route::get('customer-import-configurations/{configuration}/runs', [ImportRunController::class, 'index'])->name('customer-import-configurations.runs.index');
        Route::get('customer-import-configurations/{configuration}/runs/{run}', [ImportRunController::class, 'show'])->name('customer-import-configurations.runs.show');
        Route::apiResource('customer-import-configurations', ImportConfigurationController::class)
            ->parameters(['customer-import-configurations' => 'configuration'])
            ->except(['create', 'edit']);
        // `rotate-key` precede l'apiResource : sans cela `{configuration}` la
        // capterait comme un identifiant.
        Route::post('customer-api-configurations/{configuration}/rotate-key', [ApiConfigurationController::class, 'rotateKey'])->name('customer-api-configurations.rotate-key');
        Route::apiResource('customer-api-configurations', ApiConfigurationController::class)
            ->parameters(['customer-api-configurations' => 'configuration'])
            ->except(['create', 'edit']);
        Route::apiResource('customer-export-configurations', ExportConfigurationController::class)
            ->parameters(['customer-export-configurations' => 'configuration'])
            ->except(['create', 'edit']);

        Route::post('export-jobs/{exportJob}/retry', [ExportJobController::class, 'retry'])->name('export-jobs.retry');
        Route::apiResource('export-jobs', ExportJobController::class)
            ->parameters(['export-jobs' => 'exportJob'])
            ->only(['index', 'store', 'show']);

        // Modeles : messages et documents, une seule table et une seule API.
        Route::apiResource('templates', TemplateController::class)
            ->except(['create', 'edit']);

        // Communication

        Route::apiResource('communication-rules', CommunicationRuleController::class)
            ->parameters(['communication-rules' => 'communicationRule'])
            ->except(['create', 'edit']);

        Route::get('orders/{order}/communications', [OrderCommunicationController::class, 'byOrder'])->name('orders.communications.index');
        Route::post('orders/{order}/communications', [OrderCommunicationController::class, 'storeForOrder'])->name('orders.communications.store');

        // Les transitions precedent l'apiResource : sans cela `{orderCommunication}`
        // capterait `queue`, `cancel` et `retry` comme des identifiants.
        Route::post('order-communications/{orderCommunication}/queue', [OrderCommunicationStateController::class, 'queue'])->name('order-communications.queue');
        Route::post('order-communications/{orderCommunication}/cancel', [OrderCommunicationStateController::class, 'cancel'])->name('order-communications.cancel');
        Route::post('order-communications/{orderCommunication}/retry', [OrderCommunicationStateController::class, 'retry'])->name('order-communications.retry');
        Route::apiResource('order-communications.attachments', CommunicationAttachmentController::class)
            ->parameters(['order-communications' => 'orderCommunication', 'attachments' => 'attachment'])
            ->only(['index', 'store', 'show', 'destroy']);
        Route::apiResource('order-communications', OrderCommunicationController::class)
            ->parameters(['order-communications' => 'orderCommunication'])
            ->except(['create', 'edit']);

        // Encaissements sur un service : attendu, déclarations du chauffeur, validation.
        require __DIR__.'/collections.php';
    });
});
