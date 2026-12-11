<?php

namespace App\Providers;

use App\Modules\Collections\Listeners\GuardOrderCollections;
use App\Modules\Communications\Listeners\CreateCommunicationsForOrderEvents;
use App\Modules\CustomerPortal\Services\CurrentCustomerContext;
use App\Modules\CustomerPortal\Services\CustomerStatusLabels;
use App\Modules\Documents\Console\PurgeDeletedDocuments;
use App\Modules\Exports\Services\OrderStatusExportTrigger;
use App\Modules\Identity\Services\PasswordResetUrl;
use App\Modules\Integrations\Services\CustomerApiContext;
use App\Modules\Mobile\Services\CurrentMobileContext;
use App\Modules\Orders\Events\OrderCreated;
use App\Modules\Orders\Events\OrderStatusChanged;
use App\Modules\Orders\Models\Order;
use App\Modules\Orders\Models\OrderService;
use App\Modules\Orders\Models\OrderServicePackage;
use App\Modules\PackageAnomalies\Listeners\SettleRegularization;
use App\Modules\PackageAnomalies\Services\RegularizationApprovalGuard;
use App\Modules\PackageAnomalies\Services\RegularizationLedger;
use App\Modules\PackageAnomalies\Services\RegularizationOrigin;
use App\Modules\Packages\Models\Package;
use App\Modules\ProviderPortal\Services\CurrentProviderContext;
use App\Modules\ProviderPortal\Services\ProviderStatusLabels;
use App\Modules\Statuses\Services\DefaultStatuses;
use App\Modules\Statuses\Services\StatusLabels;
use App\Modules\Statuses\Services\StatusPropagator;
use App\Modules\Stock\Contracts\OrderLineStockSettlements;
use App\Modules\Stock\Contracts\StockAdjustmentApprovalGuard;
use App\Modules\Stock\Contracts\StockAdjustmentRequestOrigin;
use App\Modules\Stock\Events\StockAdjustmentRequestReviewed;
use App\OpenApi\AddOrganizationHeader;
use App\OpenApi\DocumentExternalPerimeter;
use App\OpenApi\DocumentStandardErrors;
use App\Shared\Database\MorphMap;
use App\Shared\Health\CheckApplicationHealth;
use App\Shared\Http\RateLimits\MobileRateLimits;
use App\Shared\Http\RateLimits\PortalRateLimits;
use App\Shared\Organizations\CurrentOrganizationContext;
use Dedoc\Scramble\Scramble;
use Illuminate\Auth\Notifications\ResetPassword;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Foundation\Events\DiagnosingHealth;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        $this->app->scoped(CurrentOrganizationContext::class);
        // Meme portee que le contexte d'organisation : le portail client le
        // remplit dans le middleware, les controleurs le relisent. Sans liaison
        // par requete, chacun recevrait une instance vierge.
        $this->app->scoped(CustomerApiContext::class);
        // Le Customer courant du portail client (utilisateurs humains) :
        // resolu par `customer.portal`, relu par tout ce qui suit.
        $this->app->scoped(CurrentCustomerContext::class);
        // Le fournisseur courant du portail fournisseur : resolu par
        // `provider.portal`, relu par tout ce qui suit.
        $this->app->scoped(CurrentProviderContext::class);
        $this->app->scoped(ProviderStatusLabels::class);
        // Application mobile : un contexte par requête, partagé du middleware au contrôleur.
        $this->app->scoped(CurrentMobileContext::class);
        $this->app->scoped(StatusLabels::class);
        // Libellés de statuts du portail : le référentiel est lu une fois par
        // requête, pas une fois par commande de la liste.
        $this->app->scoped(CustomerStatusLabels::class);
        // Les statuts par defaut choisis sont lus une fois par requete : une
        // memoire de processus survivrait au changement de reglage.
        $this->app->scoped(DefaultStatuses::class);
        // Le propagateur suit la chaine en cours — colis, puis service, puis
        // commande — et doit repartir a neuf a la requete suivante.
        $this->app->scoped(StatusPropagator::class);
        // Le stock ignore les anomalies de colis : il lit ces trois contrats, le module les remplit.
        $this->app->bind(OrderLineStockSettlements::class, RegularizationLedger::class);
        $this->app->bind(StockAdjustmentApprovalGuard::class, RegularizationApprovalGuard::class);
        $this->app->bind(StockAdjustmentRequestOrigin::class, RegularizationOrigin::class);
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        MorphMap::register();

        // Le lien de reinitialisation menait a `route('password.reset')`, un nom
        // que rien ne porte : la route de l'API s'appelle `auth.password.reset`,
        // prefixee par son groupe. La notification levait donc une exception a
        // chaque envoi.
        //
        // La renommer n'aurait rien resolu : cette route est un `POST`, elle
        // n'affiche rien. Un lien recu par courriel s'ouvre dans un navigateur,
        // et doit donc mener a l'interface.
        ResetPassword::createUrlUsing(
            static fn (mixed $notifiable, string $token): string => app(PasswordResetUrl::class)
                ->for($notifiable, $token),
        );

        // Enregistrement explicite : la decouverte automatique de Laravel ne
        // parcourt que `app/Listeners`, et les ecouteurs du projet vivent dans
        // leur module. Les y deplacer aurait separe chacun du domaine qu'il
        // sert.
        Event::listen(OrderCreated::class, [CreateCommunicationsForOrderEvents::class, 'handleCreated']);
        Event::listen(OrderStatusChanged::class, [CreateCommunicationsForOrderEvents::class, 'handleStatusChanged']);
        // Phase 6 : le statut part aussi vers les systèmes clients abonnés
        // (REST Push), par un ExportJob mis en file après commit.
        Event::listen(OrderStatusChanged::class, [OrderStatusExportTrigger::class, 'handle']);
        foreach ([OrderService::class, OrderServicePackage::class, Package::class] as $model) {
            Event::listen('eloquent.updated: '.$model, [OrderStatusExportTrigger::class, 'detailChanged']);
        }
        // Phase 8 : `/up` vérifie aussi la base, le disque privé et le cache.
        Event::listen(DiagnosingHealth::class, [CheckApplicationHealth::class, 'handle']);
        // Une demande de correction tranchée : l'anomalie de colis qui l'a déposée suit.
        Event::listen(StockAdjustmentRequestReviewed::class, [SettleRegularization::class, 'handle']);
        // Un encaissement engagé fige ce qui touche son argent : annuler, supprimer, changer de devise ou de client.
        foreach (['updating' => 'orderUpdating', 'updated' => 'orderUpdated', 'deleting' => 'orderDeleting'] as $event => $method) {
            Event::listen("eloquent.{$event}: ".Order::class, [GuardOrderCollections::class, $method]);
        }
        Event::listen('eloquent.updating: '.OrderService::class, [GuardOrderCollections::class, 'serviceUpdating']);
        Event::listen('eloquent.deleting: '.OrderService::class, [GuardOrderCollections::class, 'serviceDeleting']);

        // Toute entite qui nait sans statut recoit celui que l'administrateur a
        // choisi dans le referentiel. L'ecoute est generale : un module ajoute
        // demain est servi sans etre nomme.
        Event::listen('eloquent.creating: *', static function (string $event, array $payload): void {
            if (($payload[0] ?? null) instanceof Model) {
                app(DefaultStatuses::class)->apply($payload[0]);
            }
        });

        // Un statut qui change entraine ses voisins — les colis d'un service, la
        // commande d'un colis — selon les regles que l'administrateur declare.
        Event::listen('eloquent.updated: *', static function (string $event, array $payload): void {
            if (($payload[0] ?? null) instanceof Model) {
                app(StatusPropagator::class)->handle($payload[0]);
            }
        });
        // Périmètre externe (portail, lien public, API par clé) : Phase 7.
        PortalRateLimits::register();
        MobileRateLimits::register();

        Scramble::configure()->withOperationTransformers([
            AddOrganizationHeader::class,
            DocumentStandardErrors::class,
            DocumentExternalPerimeter::class,
        ]);

        if ($this->app->runningInConsole()) {
            $this->commands([PurgeDeletedDocuments::class]);
        }
    }
}
