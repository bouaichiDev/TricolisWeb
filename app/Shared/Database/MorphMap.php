<?php

declare(strict_types=1);

namespace App\Shared\Database;

use App\Modules\Addresses\Models\Address;
use App\Modules\Addresses\Models\EntityAddress;
use App\Modules\Agencies\Models\Agency;
use App\Modules\Agencies\Models\Depot;
use App\Modules\Agencies\Models\DepotDock;
use App\Modules\Billing\Models\Invoice;
use App\Modules\Billing\Models\InvoiceLine;
use App\Modules\Billing\Models\InvoiceLineAddressSnapshot;
use App\Modules\Catalogs\Models\CustomerCatalog;
use App\Modules\Catalogs\Models\CustomerCatalogItem;
use App\Modules\Claims\Models\Claim;
use App\Modules\Collections\Models\CollectionDeclaration;
use App\Modules\Collections\Models\OrderServiceCollection;
use App\Modules\Communications\Models\CommunicationAttachment;
use App\Modules\Communications\Models\CommunicationRule;
use App\Modules\Communications\Models\OrderCommunication;
use App\Modules\Contacts\Models\AddressContact;
use App\Modules\Contacts\Models\Contact;
use App\Modules\Contacts\Models\EntityContact;
use App\Modules\CustomerPortal\Models\CustomerUser;
use App\Modules\CustomerPortal\Models\CustomerUserInvitation;
use App\Modules\CustomerPortal\Models\PublicTrackingLink;
use App\Modules\Customers\Models\Customer;
use App\Modules\Customers\Models\CustomerSite;
use App\Modules\DepotFlows\Models\DepotPickup;
use App\Modules\DepotFlows\Models\DepotTransfer;
use App\Modules\DepotFlows\Models\PackageInventory;
use App\Modules\Documents\Models\Document;
use App\Modules\Documents\Models\DocumentLink;
use App\Modules\Drivers\Models\Driver;
use App\Modules\Drivers\Models\DriverActivity;
use App\Modules\Drivers\Models\Team;
use App\Modules\Exports\Models\CustomerExportConfiguration;
use App\Modules\Exports\Models\ExportJob;
use App\Modules\Fleet\Models\Trailer;
use App\Modules\Fleet\Models\Vehicle;
use App\Modules\Identity\Models\Role;
use App\Modules\Identity\Models\User;
use App\Modules\Integrations\Models\CustomerApiConfiguration;
use App\Modules\Integrations\Models\CustomerImportConfiguration;
use App\Modules\Mobile\Models\MobileDevice;
use App\Modules\Mobile\Models\MobileOperation;
use App\Modules\Orders\Models\Order;
use App\Modules\Orders\Models\OrderLine;
use App\Modules\Orders\Models\OrderService;
use App\Modules\Orders\Models\OrderServiceContact;
use App\Modules\Orders\Models\OrderServicePackage;
use App\Modules\Orders\Models\Service;
use App\Modules\Organizations\Models\Organization;
use App\Modules\Organizations\Models\OrganizationUser;
use App\Modules\Organizations\Models\Subscription;
use App\Modules\PackageAnomalies\Models\PackageAnomaly;
use App\Modules\PackageAnomalies\Models\PackageAnomalyReintegration;
use App\Modules\Packages\Models\Package;
use App\Modules\Packages\Models\PackageBarcode;
use App\Modules\Packages\Models\PackageOrderLine;
use App\Modules\Pallets\Models\Pallet;
use App\Modules\ProofOfDelivery\Models\ProofOfDelivery;
use App\Modules\ProviderPortal\Models\ProviderUser;
use App\Modules\ProviderPortal\Models\ProviderUserInvitation;
use App\Modules\Providers\Models\Provider;
use App\Modules\ProviderSettlements\Models\ProviderSettlement;
use App\Modules\ProviderSettlements\Models\ProviderSettlementLine;
use App\Modules\Receptions\Models\DepotUser;
use App\Modules\Receptions\Models\ExceptionalCreation;
use App\Modules\Receptions\Models\ProvisionalPackage;
use App\Modules\Receptions\Models\Reception;
use App\Modules\Receptions\Models\ReceptionException;
use App\Modules\Receptions\Models\ReceptionPackage;
use App\Modules\Resources\Models\HandlingEquipment;
use App\Modules\Resources\Models\MeasurementUnit;
use App\Modules\Resources\Models\Qualification;
use App\Modules\Resources\Models\ResourceCapacity;
use App\Modules\Resources\Models\ResourceQualification;
use App\Modules\Statuses\Models\Status;
use App\Modules\Stock\Models\StockAdjustmentRequest;
use App\Modules\Stock\Models\StockBalance;
use App\Modules\Stock\Models\StockItem;
use App\Modules\Stock\Models\StockLocation;
use App\Modules\Stock\Models\StockMovement;
use App\Modules\Stock\Models\StockReservation;
use App\Modules\Templates\Models\Template;
use App\Modules\Tours\Models\ServiceExecution;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Models\TourPeriod;
use App\Modules\Tours\Models\TourPeriodAssignment;
use App\Modules\Tours\Models\TourPreparation;
use App\Modules\Tours\Models\TourReturn;
use App\Modules\Tours\Models\TourReturnLine;
use App\Modules\Tours\Models\TourStop;
use App\Modules\Tours\Models\TourStopService;
use App\Modules\Tracking\Models\TrackingEvent;
use App\Modules\Types\Models\Type;
use App\Modules\Types\Models\TypeItem;
use Illuminate\Database\Eloquent\Relations\Relation;

/**
 * Valeurs mÃ©tier stables utilisÃ©es pour les relations polymorphes.
 *
 * Aucun nom de classe PHP n'est stockÃ© en base. Seules les entitÃ©s rÃ©ellement
 * livrÃ©es y figurent : les alias des modules futurs (fournisseurs, chauffeurs,
 * vÃ©hicules, rÃ©clamations, factures) seront ajoutÃ©s avec leur module.
 */
final class MorphMap
{
    public const string STATUS = 'status';

    public const string ORGANIZATION = 'organization';

    public const string USER = 'user';

    public const string ORGANIZATION_USER = 'organization_user';

    public const string SUBSCRIPTION = 'subscription';

    public const string ROLE = 'role';

    public const string AGENCY = 'agency';

    public const string ADDRESS = 'address';

    public const string CONTACT = 'contact';

    public const string DEPOT = 'depot';

    public const string CUSTOMER = 'customer';

    public const string CUSTOMER_SITE = 'customer_site';

    public const string ORDER = 'order';

    public const string DOCUMENT = 'document';

    public const string ORDER_LINE = 'order_line';

    public const string ORDER_SERVICE = 'order_service';

    public const string ORDER_SERVICE_CONTACT = 'order_service_contact';

    public const string ORDER_SERVICE_PACKAGE = 'order_service_package';

    public const string SERVICE = 'service';

    public const string CUSTOMER_CATALOG = 'customer_catalog';

    public const string CUSTOMER_CATALOG_ITEM = 'customer_catalog_item';

    public const string PACKAGE = 'package';

    public const string PACKAGE_ANOMALY = 'package_anomaly';

    public const string TYPE = 'type';

    public const string TYPE_ITEM = 'type_item';

    public const string PACKAGE_ORDER_LINE = 'package_order_line';

    public const string PROVIDER = 'provider';

    public const string DRIVER = 'driver';

    public const string DRIVER_ACTIVITY = 'driver_activity';

    public const string VEHICLE = 'vehicle';

    public const string TRAILER = 'trailer';

    public const string HANDLING_EQUIPMENT = 'handling_equipment';

    public const string TEAM = 'team';

    public const string ENTITY_ADDRESS = 'entity_address';

    public const string ENTITY_CONTACT = 'entity_contact';

    public const string ADDRESS_CONTACT = 'address_contact';

    public const string DOCUMENT_LINK = 'document_link';

    public const string TOUR = 'tour';

    public const string TOUR_STOP = 'tour_stop';

    public const string TOUR_STOP_SERVICE = 'tour_stop_service';

    public const string SERVICE_EXECUTION = 'service_execution';

    public const string TOUR_RETURN = 'tour_return';

    public const string TOUR_RETURN_LINE = 'tour_return_line';

    public const string TOUR_PERIOD = 'tour_period';

    public const string TOUR_PERIOD_ASSIGNMENT = 'tour_period_assignment';

    public const string TRACKING_EVENT = 'tracking_event';

    public const string PROOF_OF_DELIVERY = 'proof_of_delivery';

    public const string CLAIM = 'claim';

    public const string INVOICE = 'invoice';

    public const string INVOICE_LINE = 'invoice_line';

    public const string INVOICE_LINE_ADDRESS_SNAPSHOT = 'invoice_line_address_snapshot';

    public const string PROVIDER_SETTLEMENT = 'provider_settlement';

    public const string PROVIDER_SETTLEMENT_LINE = 'provider_settlement_line';

    public const string STOCK_ITEM = 'stock_item';

    public const string STOCK_LOCATION = 'stock_location';

    public const string STOCK_BALANCE = 'stock_balance';

    public const string STOCK_MOVEMENT = 'stock_movement';

    public const string STOCK_RESERVATION = 'stock_reservation';

    public const string CUSTOMER_IMPORT_CONFIGURATION = 'customer_import_configuration';

    public const string CUSTOMER_API_CONFIGURATION = 'customer_api_configuration';

    public const string CUSTOMER_EXPORT_CONFIGURATION = 'customer_export_configuration';

    public const string EXPORT_JOB = 'export_job';

    public const string TEMPLATE = 'template';

    public const string COMMUNICATION_RULE = 'communication_rule';

    public const string ORDER_COMMUNICATION = 'order_communication';

    public const string COMMUNICATION_ATTACHMENT = 'communication_attachment';

    public const string CUSTOMER_USER = 'customer_user';

    public const string CUSTOMER_USER_INVITATION = 'customer_user_invitation';

    public const string PROVIDER_USER = 'provider_user';

    public const string PROVIDER_USER_INVITATION = 'provider_user_invitation';

    public const string PUBLIC_TRACKING_LINK = 'public_tracking_link';

    public const string STOCK_ADJUSTMENT_REQUEST = 'stock_adjustment_request';

    public const string STOCK_REINTEGRATION = 'stock_reintegration';

    public const string RECEPTION = 'reception';

    public const string RECEPTION_PACKAGE = 'reception_package';

    public const string RECEPTION_EXCEPTION = 'reception_exception';

    public const string EXCEPTIONAL_CREATION = 'exceptional_creation';

    public const string DEPOT_DOCK = 'depot_dock';

    public const string TOUR_PREPARATION = 'tour_preparation';

    public const string PALLET = 'pallet';

    public const string PROVISIONAL_PACKAGE = 'provisional_package';

    public const string PACKAGE_BARCODE = 'package_barcode';

    public const string DEPOT_PICKUP = 'depot_pickup';

    public const string DEPOT_TRANSFER = 'depot_transfer';

    public const string PACKAGE_INVENTORY = 'package_inventory';

    public const string DEPOT_USER = 'depot_user';

    public const string MOBILE_OPERATION = 'mobile_operation';

    public const string MOBILE_DEVICE = 'mobile_device';

    public const string ORDER_SERVICE_COLLECTION = 'order_service_collection';

    public const string COLLECTION_DECLARATION = 'collection_declaration';

    public const string MEASUREMENT_UNIT = 'measurement_unit';

    public const string RESOURCE_CAPACITY = 'resource_capacity';

    public const string QUALIFICATION = 'qualification';

    public const string RESOURCE_QUALIFICATION = 'resource_qualification';

    /**
     * Enregistre la morph map auprÃ¨s d'Eloquent.
     *
     * Les tables de liaison y figurent aussi : elles ne portent pas de relation
     * polymorphe, mais elles sont auditÃ©es, et `AuditLog.entity_type` ne doit
     * jamais contenir un nom de classe PHP.
     */
    public static function register(): void
    {
        Relation::morphMap([
            self::STATUS => Status::class,
            self::ORGANIZATION => Organization::class,
            self::USER => User::class,
            self::ORGANIZATION_USER => OrganizationUser::class,
            self::SUBSCRIPTION => Subscription::class,
            self::ROLE => Role::class,
            self::AGENCY => Agency::class,
            self::ADDRESS => Address::class,
            self::CONTACT => Contact::class,
            self::DEPOT => Depot::class,
            self::CUSTOMER => Customer::class,
            self::CUSTOMER_SITE => CustomerSite::class,
            self::DOCUMENT => Document::class,
            self::ORDER => Order::class,
            self::ORDER_LINE => OrderLine::class,
            self::ORDER_SERVICE => OrderService::class,
            self::ORDER_SERVICE_CONTACT => OrderServiceContact::class,
            self::ORDER_SERVICE_PACKAGE => OrderServicePackage::class,
            self::SERVICE => Service::class,
            self::CUSTOMER_CATALOG => CustomerCatalog::class,
            self::CUSTOMER_CATALOG_ITEM => CustomerCatalogItem::class,
            self::PACKAGE => Package::class,
            self::PACKAGE_ANOMALY => PackageAnomaly::class,
            self::TYPE => Type::class,
            self::TYPE_ITEM => TypeItem::class,
            self::PACKAGE_ORDER_LINE => PackageOrderLine::class,
            self::PROVIDER => Provider::class,
            self::DRIVER => Driver::class,
            self::DRIVER_ACTIVITY => DriverActivity::class,
            self::VEHICLE => Vehicle::class,
            self::TRAILER => Trailer::class,
            self::HANDLING_EQUIPMENT => HandlingEquipment::class,
            self::TEAM => Team::class,
            self::ENTITY_ADDRESS => EntityAddress::class,
            self::ENTITY_CONTACT => EntityContact::class,
            self::ADDRESS_CONTACT => AddressContact::class,
            self::DOCUMENT_LINK => DocumentLink::class,
            self::TOUR => Tour::class,
            self::TOUR_STOP => TourStop::class,
            self::TOUR_STOP_SERVICE => TourStopService::class,
            self::SERVICE_EXECUTION => ServiceExecution::class,
            self::TOUR_RETURN => TourReturn::class,
            self::TOUR_RETURN_LINE => TourReturnLine::class,
            self::TOUR_PERIOD => TourPeriod::class,
            self::TOUR_PERIOD_ASSIGNMENT => TourPeriodAssignment::class,
            self::TRACKING_EVENT => TrackingEvent::class,
            self::PROOF_OF_DELIVERY => ProofOfDelivery::class,
            self::CLAIM => Claim::class,
            self::INVOICE => Invoice::class,
            self::INVOICE_LINE => InvoiceLine::class,
            self::INVOICE_LINE_ADDRESS_SNAPSHOT => InvoiceLineAddressSnapshot::class,
            self::PROVIDER_SETTLEMENT => ProviderSettlement::class,
            self::PROVIDER_SETTLEMENT_LINE => ProviderSettlementLine::class,
            self::STOCK_ITEM => StockItem::class,
            self::STOCK_LOCATION => StockLocation::class,
            self::STOCK_BALANCE => StockBalance::class,
            self::STOCK_MOVEMENT => StockMovement::class,
            self::STOCK_RESERVATION => StockReservation::class,
            self::CUSTOMER_IMPORT_CONFIGURATION => CustomerImportConfiguration::class,
            self::CUSTOMER_API_CONFIGURATION => CustomerApiConfiguration::class,
            self::CUSTOMER_EXPORT_CONFIGURATION => CustomerExportConfiguration::class,
            self::EXPORT_JOB => ExportJob::class,
            self::TEMPLATE => Template::class,
            self::COMMUNICATION_RULE => CommunicationRule::class,
            self::ORDER_COMMUNICATION => OrderCommunication::class,
            self::COMMUNICATION_ATTACHMENT => CommunicationAttachment::class,
            self::CUSTOMER_USER => CustomerUser::class,
            self::CUSTOMER_USER_INVITATION => CustomerUserInvitation::class,
            self::PROVIDER_USER => ProviderUser::class,
            self::PROVIDER_USER_INVITATION => ProviderUserInvitation::class,
            self::RECEPTION => Reception::class,
            self::RECEPTION_PACKAGE => ReceptionPackage::class,
            self::RECEPTION_EXCEPTION => ReceptionException::class,
            self::EXCEPTIONAL_CREATION => ExceptionalCreation::class,
            self::DEPOT_DOCK => DepotDock::class,
            self::TOUR_PREPARATION => TourPreparation::class,
            self::PALLET => Pallet::class,
            self::PROVISIONAL_PACKAGE => ProvisionalPackage::class,
            self::PACKAGE_BARCODE => PackageBarcode::class,
            self::DEPOT_PICKUP => DepotPickup::class,
            self::DEPOT_TRANSFER => DepotTransfer::class,
            self::PACKAGE_INVENTORY => PackageInventory::class,
            self::MOBILE_OPERATION => MobileOperation::class,
            self::MOBILE_DEVICE => MobileDevice::class,
            self::DEPOT_USER => DepotUser::class,
            self::PUBLIC_TRACKING_LINK => PublicTrackingLink::class,
            self::STOCK_ADJUSTMENT_REQUEST => StockAdjustmentRequest::class,
            self::STOCK_REINTEGRATION => PackageAnomalyReintegration::class,
            self::ORDER_SERVICE_COLLECTION => OrderServiceCollection::class,
            self::COLLECTION_DECLARATION => CollectionDeclaration::class,
            self::MEASUREMENT_UNIT => MeasurementUnit::class,
            self::RESOURCE_CAPACITY => ResourceCapacity::class,
            self::QUALIFICATION => Qualification::class,
            self::RESOURCE_QUALIFICATION => ResourceQualification::class,
        ]);
    }

    /**
     * Alias mÃ©tier connus, indexÃ©s par alias.
     *
     * Sert notamment Ã  valider `StockMovement.sourceEntityType` : la liste des
     * types autorisÃ©s est **dÃ©rivÃ©e** de la morph map, jamais recopiÃ©e â€” une
     * copie divergerait au premier module ajoutÃ©.
     *
     * @return array<string, class-string>
     */
    public static function registered(): array
    {
        /** @var array<string, class-string> $map */
        $map = Relation::morphMap();

        return $map;
    }

    /**
     * Retourne la classe Eloquent associÃ©e Ã  un alias morphique.
     *
     * @return class-string|null
     */
    public static function class(string $alias): ?string
    {
        /** @var array<string, class-string>|null $map */
        $map = Relation::morphMap();

        return $map[$alias] ?? null;
    }

    /**
     * Retourne l'alias morphique d'une classe Eloquent.
     *
     * Reciproque de `class()`. Sans elle, chaque appelant refaisait un
     * `array_flip` de la morph map, ou pire, ecrivait l'alias en dur.
     */
    public static function aliasFor(string $class): ?string
    {
        /** @var array<string, class-string> $map */
        $map = Relation::morphMap();

        $alias = array_search($class, $map, true);

        return $alias === false ? null : $alias;
    }
}
