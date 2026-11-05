<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync;

use App\Modules\Drivers\Models\Driver;
use App\Modules\Mobile\Services\CurrentMobileContext;
use App\Modules\Mobile\Services\MobileAccess;
use App\Modules\Orders\Models\OrderServicePackage;
use App\Modules\Tours\Actions\AdvanceTourStop;
use App\Modules\Tours\Enums\TourStopStatus;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Models\TourStop;
use App\Modules\Tours\Services\TruckLines;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

/**
 * Retrouve, pour une opération de préparation, la tournée et le colis visés :
 * droit d'abord, puis tournée d'un dépôt servi (relu au moment de
 * l'application) encore à préparer, puis colis d'un service **encore actif**
 * de la tournée — une tournée replanifiée pendant la coupure ne se prépare
 * pas à l'aveugle. Hors périmètre, rien « n'existe ».
 */
final readonly class TourLines
{
    public function __construct(private DepotTours $tours, private DriverTours $drivers) {}

    /**
     * La tournée du chauffeur du compte : être son chauffeur affecté (relu au
     * moment de l'application) est l'autorisation. Réaffectée ou annulée, elle
     * « n'existe » plus pour lui. Terminée aussi, sauf pour une opération passée
     * en `$operation` dont l'heure précède la clôture (`DriverEventTime`) : ce qui
     * a eu lieu avant reste à enregistrer, quand il arrive.
     *
     * @param  array<string, mixed>|null  $operation
     */
    public function driverTour(CurrentMobileContext $context, string $tourId, ?array $operation = null): Tour
    {
        $driver = $context->driver();
        if ($driver === null || ! $context->can(MobileAccess::DRIVER)) {
            throw new AccessDeniedHttpException('Seul le chauffeur de la tournée la charge.');
        }

        $active = $this->drivers->assigned(Tour::query(), $context->organizationId(), $driver->id)->whereKey($tourId)->first();
        if ($active !== null) {
            return $active;
        }

        $closed = $operation === null ? null : Tour::where('organization_id', $context->organizationId())->where('driver_id', $driver->id)->whereKey($tourId)->first();
        if ($closed !== null && DriverEventTime::precedesClosure($closed, (array) $operation)) {
            return $closed;
        }

        throw new NotFoundHttpException('Tournée introuvable.');
    }

    /**
     * La tournée du chauffeur du compte, pour en faire le retour : être son
     * chauffeur affecté (relu au moment de l'application) suffit, quels que
     * soient son statut et sa date. Un colis descend du camion même d'une tournée
     * terminée ou ancienne, et une opération hors ligne n'est pas perdue pour autant. Même d'une fiche
     * désactivée entre-temps : ce colis est dans son camion.
     */
    public function driverReturnTour(CurrentMobileContext $context, string $tourId): Tour
    {
        return $this->ownTour($context, $tourId, 'Seul le chauffeur de la tournée la décharge.', $context->returningDriver());
    }

    /** La tournée du chauffeur du compte, pour la terminer : même règle, une clôture hors ligne n'est pas perdue. */
    public function driverTourToClose(CurrentMobileContext $context, string $tourId): Tour
    {
        return $this->ownTour($context, $tourId, 'Seul le chauffeur de la tournée la termine.', $context->driver());
    }

    private function ownTour(CurrentMobileContext $context, string $tourId, string $denied, ?Driver $driver): Tour
    {
        if ($driver === null || ! $context->can(MobileAccess::DRIVER)) {
            throw new AccessDeniedHttpException($denied);
        }

        return Tour::where('organization_id', $context->organizationId())->where('driver_id', $driver->id)->whereKey($tourId)->first()
            ?? throw new NotFoundHttpException('Tournée introuvable.');
    }

    /**
     * L'arrêt **atteint** (arrivé ou en cours) où ce service est planifié,
     * activement, sur la tournée : on ne livre ni ne clôt avant d'être arrivé. Sur
     * une tournée clôturée, l'arrêt est fermé : il a été atteint s'il a été terminé,
     * ou si une arrivée y a été notée avant qu'il soit passé.
     */
    public function reachedStop(Tour $tour, string $orderServiceId): TourStop
    {
        $stop = $this->serviceStop($tour, $orderServiceId);

        $reachedBefore = DriverEventTime::closed($tour) && ($stop->status === TourStopStatus::COMPLETED || $stop->actual_arrival_at !== null);
        if (! $reachedBefore && ! in_array($stop->status, AdvanceTourStop::COMPLETE_FROM, true)) {
            throw ValidationException::withMessages(['stopId' => ['Déclarez votre arrivée à l’arrêt avant de livrer.']]);
        }

        return $stop;
    }

    /** L'arrêt où ce service est planifié, activement, sur la tournée (atteint ou non). */
    public function serviceStop(Tour $tour, string $orderServiceId): TourStop
    {
        return TourStop::where('tour_id', $tour->id)
            ->whereHas('services', static fn (Builder $planned) => $planned->where('is_active_assignment', true)->where('order_service_id', $orderServiceId))->first()
            ?? throw new NotFoundHttpException('Ce service n’est pas (ou plus) dans cette tournée.');
    }

    /**
     * Une tournée d'un dépôt servi (relu au moment de l'application), pour en
     * réceptionner le retour : le droit d'abord, puis le périmètre. Quel que
     * soit son état — un colis revient même d'une tournée terminée.
     */
    public function returnTour(CurrentMobileContext $context, string $tourId, string $permission): Tour
    {
        if (! $context->can($permission)) {
            throw new AccessDeniedHttpException('Vous n’avez pas le droit de réceptionner les retours de tournée.');
        }

        return ($context->depotIds() === [] ? null
            : Tour::where('organization_id', $context->organizationId())->whereIn('depot_id', $context->depotIds())->whereKey($tourId)->first())
            ?? throw new NotFoundHttpException('Tournée introuvable.');
    }

    public function tour(CurrentMobileContext $context, string $tourId, string $permission): Tour
    {
        if (! $context->can($permission)) {
            throw new AccessDeniedHttpException('Vous n’avez pas le droit de préparer une tournée.');
        }

        $tour = $context->depotIds() === [] ? null
            : Tour::where('organization_id', $context->organizationId())->whereIn('depot_id', $context->depotIds())->whereKey($tourId)->first();
        if ($tour === null) {
            throw new NotFoundHttpException('Tournée introuvable.');
        }
        if (! $this->tours->preparable(Tour::whereKey($tour->id), $context->organizationId(), (string) $tour->depot_id)->exists()) {
            throw ValidationException::withMessages(['tourId' => ['Cette tournée n’est plus à préparer.']]);
        }

        return $tour;
    }

    /**
     * Le colis visé, par sa ligne ou son code-barres, parmi ceux des services actifs de la tournée.
     */
    public function line(Tour $tour, ?string $lineId, ?string $barcode): OrderServicePackage
    {
        $found = OrderServicePackage::whereHas('orderService.tourStopServices', static fn (Builder $planned) => $planned->where('is_active_assignment', true)
            ->whereHas('tourStop', static fn (Builder $stop) => $stop->where('tour_id', $tour->id)))
            ->when($lineId !== null, static fn ($query) => $query->whereKey($lineId),
                static fn ($query) => $query->whereHas('package', static fn (Builder $package) => $package->where('barcode', trim((string) $barcode))))
            ->limit(2)->get();

        if ($found->count() > 1) {
            throw ValidationException::withMessages(['packageBarcode' => ['Plusieurs colis portent ce code dans la tournée : choisissez-le dans la liste.']]);
        }

        return $found->first() ?? throw new NotFoundHttpException('Ce colis n’est pas (ou plus) dans cette tournée.');
    }

    /**
     * Le colis à décharger, par sa ligne ou son code-barres : d'un service
     * actif de la tournée, ou chargé dessus avant une replanification
     * (`TruckLines`) — il est dans ce camion, il doit pouvoir en descendre.
     */
    public function truckLine(Tour $tour, ?string $lineId, ?string $barcode): OrderServicePackage
    {
        $found = TruckLines::of($tour)->when($lineId !== null, static fn ($query) => $query->whereKey($lineId),
            static fn ($query) => $query->whereHas('package', static fn (Builder $package) => $package->where('barcode', trim((string) $barcode))))
            ->limit(2)->get();

        if ($found->count() > 1) {
            throw ValidationException::withMessages(['packageBarcode' => ['Plusieurs colis portent ce code dans la tournée : choisissez-le dans la liste.']]);
        }

        return $found->first() ?? throw new NotFoundHttpException('Ce colis n’est pas (ou plus) dans cette tournée.');
    }

    /**
     * La ligne telle que l'appareil la voit, pour la réponse.
     *
     * @return array<string, mixed>
     */
    public function row(Tour $tour, OrderServicePackage $line): array
    {
        return (array) $this->tours->line($tour->organization_id, (string) $tour->depot_id, $tour->id, $line->id);
    }
}
