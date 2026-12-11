<?php

declare(strict_types=1);

namespace App\Modules\Planning;

use App\Modules\Addresses\Models\Address;
use App\Modules\Fleet\Models\Vehicle;
use App\Modules\Orders\Models\OrderService;
use App\Modules\Planning\Console\PurgeRouteEstimates;
use App\Modules\Planning\Estimates\RouteEstimateInvalidator as Invalidate;
use App\Modules\Planning\Schedule\TourScheduleInputs;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Models\TourStop;
use App\Modules\Tours\Models\TourStopService;
use Illuminate\Support\ServiceProvider;

/**
 * Déclencheurs d'invalidation des estimés d'horaire, et la commande de purge.
 *
 * Écoute des modèles plutôt qu'appels dans chaque Action : ordre des arrêts,
 * adresse, créneau, véhicule, dépôt, départ prévu se modifient par plusieurs
 * chemins (API, planification, mobile, imports). Chaque écouteur ne regarde que
 * les colonnes qui changent l'horaire, et ne lit la base que si l'une a changé.
 */
class PlanningServiceProvider extends ServiceProvider
{
    public function boot(): void
    {
        if ($this->app->runningInConsole()) {
            $this->commands([PurgeRouteEstimates::class]);
        }

        Tour::updated(static function (Tour $tour): void {
            if ($tour->wasChanged(['planned_start_at', 'planned_end_at', 'vehicle_id', 'depot_id', 'tour_date'])) {
                Invalidate::tours([$tour->id]);
            }
        });

        $stop = static fn (TourStop $stop) => Invalidate::tours([$stop->tour_id]);
        TourStop::created($stop);
        TourStop::deleted($stop);
        TourStop::updated(static function (TourStop $stop): void {
            if ($stop->wasChanged(['sequence', 'address_id'])
                || ($stop->wasChanged('status') && in_array($stop->status->value, TourScheduleInputs::EXCLUDED_STATUSES, true))) {
                Invalidate::tours([$stop->tour_id]);
            }
        });

        $line = static fn (TourStopService $line) => Invalidate::orderServiceOnStop($line->tour_stop_id);
        TourStopService::created($line);
        TourStopService::deleted($line);
        TourStopService::updated(static function (TourStopService $line): void {
            if ($line->wasChanged('is_active_assignment')) {
                Invalidate::orderServiceOnStop($line->tour_stop_id);
            }
        });

        OrderService::updated(static function (OrderService $service): void {
            if ($service->wasChanged(['requested_from', 'requested_to', 'required_time_minutes', 'service_id'])) {
                Invalidate::orderService($service->id);
            }
        });

        Address::updated(static function (Address $address): void {
            if ($address->wasChanged(['latitude', 'longitude', 'time_window_from', 'time_window_to'])) {
                Invalidate::address($address->id);
            }
        });

        Vehicle::updated(static function (Vehicle $vehicle): void {
            if ($vehicle->wasChanged(['payload_capacity', 'volume_capacity', 'end_depot_id'])) {
                Invalidate::vehicle($vehicle->id);
            }
        });
    }
}
