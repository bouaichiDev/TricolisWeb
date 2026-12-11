<?php

declare(strict_types=1);

namespace Database\Seeders;

use App\Modules\Organizations\Models\Organization;
use App\Modules\Tours\Actions\LoadServicePackage;
use App\Modules\Tours\Enums\TourStatus;
use App\Modules\Tours\Models\Tour;
use App\Shared\Support\AuditContext;
use Database\Seeders\Support\MobileDemoAccounts;
use Database\Seeders\Support\MobileDemoParcels;
use Database\Seeders\Support\MobileDemoTours;
use Dotenv\Dotenv;
use Illuminate\Database\Seeder;
use RuntimeException;

/**
 * De quoi dérouler chaque parcours Maestro (`mobile/e2e/`) : deux comptes de démonstration, deux réceptions, une
 * tournée à préparer, la tournée du chauffeur, un colis à restituer. Le déroulé est décrit dans `docs/mobile/tests-terrain.md`.
 *
 * Après le semis de base, hors de lui (comme la flotte de démonstration) :
 *
 * ```bash
 * php artisan db:seed --class=DemoMobileSeeder --env=testing
 * ```
 *
 * Réservé aux environnements local et de test. La production est refusée quoi que dise `--env` : cette option change
 * `app()->environment()`, pas la configuration chargée ni le `.env` de l'installation, qui sont donc ceux qu'on lit. Rejouable sans doublon, et sans défaire ce
 * qu'un parcours a déjà fait : pour rejouer les parcours eux-mêmes, repartir d'une base neuve.
 */
class DemoMobileSeeder extends Seeder
{
    public const string AGENT_EMAIL = 'depot.agent@demo.test';

    public const string DRIVER_EMAIL = 'chauffeur@demo.test';

    public const string PASSWORD = 'password';

    public const string DEPOT_CODE = 'demo-mobile';

    public function run(): void
    {
        $this->refuseOutsideDemo();

        $organization = Organization::where('code', DevelopmentOrganizationSeeder::ORGANIZATION_CODE)->first()
            ?? throw new RuntimeException('Organisation de développement introuvable : lancez d’abord le semis de base.');

        foreach ([ReceptionStatusSeeder::class, PreparationStatusSeeder::class, ServiceLifecycleSeeder::class, ClaimStatusSeeder::class, CollectionStatusSeeder::class, RoleSeeder::class] as $referential) {
            app()->call([app($referential), 'run']);
        }

        $accounts = MobileDemoAccounts::for($organization, self::AGENT_EMAIL, self::DRIVER_EMAIL, self::PASSWORD, self::DEPOT_CODE);
        $parcels = new MobileDemoParcels($organization, $accounts);
        $tours = new MobileDemoTours($organization, $accounts);

        $this->depot($parcels, $tours);
        $this->driver($parcels, $tours, $accounts);
        $this->restitution($parcels, $tours, $accounts, $organization->id);
    }

    private function refuseOutsideDemo(): void
    {
        $file = app()->environmentPath().DIRECTORY_SEPARATOR.'.env';
        $installed = is_file($file) ? (Dotenv::parse((string) file_get_contents($file))['APP_ENV'] ?? null) : null;

        if ($installed === 'production' || ! in_array(config('app.env'), ['local', 'testing'], true)) {
            throw new RuntimeException('Données de démonstration mobile : refusées en production comme hors des environnements local et de test.');
        }
    }

    /** Réceptions à constater (la seconde pour `offline.yaml`), et une tournée à préparer qui porte les colis de la première. */
    private function depot(MobileDemoParcels $parcels, MobileDemoTours $tours): void
    {
        $order = $parcels->order('DEMO-MOB-1');
        $parcels->reception($order, '45879', $parcels->packages($order, ['B-1', 'B-2']));
        $offline = $parcels->order('DEMO-MOB-2');
        $parcels->reception($offline, '45880', $parcels->packages($offline, ['O-1']));

        $pending = (string) config('mobile.depot.preparation.pending');
        $tours->plan($tours->tour('T-JOUR', null), $order, ['B-1' => $pending, 'B-2' => $pending], 1);
    }

    /** La tournée du chauffeur : un arrêt de livraison (dont M-2 pas prêt, R-2 à refuser) avec un encaissement, un arrêt de montage avec un article. */
    private function driver(MobileDemoParcels $parcels, MobileDemoTours $tours, MobileDemoAccounts $accounts): void
    {
        $order = $parcels->order('DEMO-MOB-3');
        $packages = $parcels->packages($order, ['M-1', 'M-2', 'M-3', 'M-4', 'R-2']);
        $tour = $tours->tour('T-MOI', $accounts->driver->id);

        $ready = (string) config('mobile.driver.loading.ready');
        $tours->plan($tour, $order, ['M-1' => $ready, 'M-2' => (string) config('mobile.depot.preparation.pending'), 'M-3' => $ready, 'R-2' => $ready], 1);
        $tours->plan($tour, $order, ['M-4' => $ready], 2, 'MONTAGE');
        $parcels->article($order, $packages['M-4'], 'ARM-PAX', 'Armoire PAX', 2);
        // Au premier arrêt, après la livraison : 120.00 à encaisser pour le compte du client.
        $tours->collection($tour, $order, 1, '120.00', 'IKEA Suisse SA', 'FACT-DEMO-MOB-3');
    }

    /**
     * X-1 chargé par le chauffeur par la vraie action (son audit fait foi), puis la tournée passe à un autre chauffeur :
     * le colis reste dans le camion du premier. Déjà fait : on ne le refait pas, un colis restitué reste restitué.
     */
    private function restitution(MobileDemoParcels $parcels, MobileDemoTours $tours, MobileDemoAccounts $accounts, string $organizationId): void
    {
        $order = $parcels->order('DEMO-MOB-4');
        $parcels->packages($order, ['X-1']);
        $existing = Tour::where('organization_id', $organizationId)->where('tour_number', 'T-REPRISE')->exists();
        $tour = $tours->tour('T-REPRISE', $accounts->driver->id);
        $ready = (string) config('mobile.driver.loading.ready');
        $line = $tours->plan($tour, $order, ['X-1' => $ready], 1)['X-1'];

        if ($existing) {
            return;
        }

        app(LoadServicePackage::class)->execute($line, $tour, $ready, (string) config('mobile.driver.loading.loaded'), new AuditContext($organizationId, $accounts->driverUser));
        $tour->update(['driver_id' => $accounts->relay->id, 'status' => TourStatus::IN_PROGRESS, 'actual_start_at' => now()]);
    }
}
