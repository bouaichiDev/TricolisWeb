<?php

declare(strict_types=1);

namespace App\Modules\Tours\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Orders\Models\OrderServicePackage;
use App\Modules\Statuses\Services\StatusMachine;
use App\Modules\Tours\DTOs\UpdateTourData;
use App\Modules\Tours\Models\Tour;
use App\Shared\Database\MorphMap;
use App\Shared\Support\AuditContext;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

/**
 * Le chauffeur valide son chargement et part : la tournée passe en cours
 * (`UpdateTourAction`, audit `tour.status_changed`), à l'heure du départ sur
 * l'appareil. Un départ déclaré partiel exige un motif. Le camion est parti :
 * un départ que le chauffeur croyait complet mais qui ne l'est pas au serveur
 * (chargement refusé, ligne ajoutée hors ligne) est **enregistré** et signalé
 * (`undeclared`), jamais refusé. Audit `tour.departed` (partiel, motif, colis
 * non chargés). Une tournée déjà partie ne réécrit rien ; une tournée qui
 * n'est plus à ce chauffeur (relue sous verrou), ou dont l'état ne permet pas
 * la transition vers « en cours » au référentiel, ne part pas. Au premier
 * départ, les ressources sont figées (`CaptureTourResources`, sans verrou de
 * ressource : la tournée est déjà verrouillée, l'ordre ressource → tournée tient).
 */
final readonly class DepartTour
{
    public function __construct(private UpdateTourAction $update, private WriteAuditLog $audit, private StatusMachine $machine, private CaptureTourResources $capture) {}

    /**
     * @param  string  $target  le statut « parti » (configuration, référentiel `tour`)
     */
    public function execute(Tour $tour, string $loaded, bool $partial, ?string $reason, CarbonInterface $departedAt, AuditContext $context, string $target): Tour
    {
        return DB::transaction(function () use ($tour, $loaded, $partial, $reason, $departedAt, $context, $target): Tour {
            $locked = Tour::whereKey($tour->getKey())->lockForUpdate()->firstOrFail();
            if ($locked->status->value === $target) {
                return $locked;
            }
            if ($locked->driver_id !== $tour->driver_id) {
                throw new NotFoundHttpException('Tournée introuvable.');
            }
            // Le cycle de vie des tournées est celui du référentiel (`status_transitions`), pas une liste du code.
            if (! $this->machine->allows(MorphMap::TOUR, $locked->status->value, $target)) {
                throw ValidationException::withMessages(['status' => ['Cette tournée ne peut pas partir dans son état actuel.']]);
            }

            // Les anomalies du chargement : un colis refusé au scan n'est jamais compté chargé.
            $missing = OrderServicePackage::with('package:id,barcode')->where('status', '!=', $loaded)
                ->whereHas('orderService.tourStopServices', static fn (Builder $planned) => $planned->where('is_active_assignment', true)
                    ->whereHas('tourStop', static fn (Builder $stop) => $stop->where('tour_id', $locked->id)))->get();
            $notLoaded = $missing->count();

            if ($partial && trim((string) $reason) === '') {
                throw ValidationException::withMessages(['reason' => ['Précisez pourquoi vous partez sans tout charger.']]);
            }

            $started = $this->update->execute($locked, UpdateTourData::fromValidated(['status' => $target, 'actualStartAt' => $departedAt]), $context);
            $this->audit->execute($context->organizationId, $context->user, 'tour.departed', $started, null,
                ['partial' => $partial || $notLoaded > 0, 'undeclared' => ! $partial && $notLoaded > 0, 'reason' => $partial ? trim((string) $reason) : null, 'notLoaded' => $notLoaded,
                    'notLoadedPackages' => $missing->map(static fn (OrderServicePackage $line): ?string => $line->package?->barcode)->filter()->sort()->values()->all()],
                null, $context->ipAddress);
            // Premier départ seulement (le renvoi est sorti plus haut) : les ressources telles qu'elles partent.
            $this->capture->execute($started);

            return $started;
        });
    }
}
