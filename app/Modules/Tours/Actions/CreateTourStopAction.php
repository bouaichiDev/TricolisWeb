<?php

declare(strict_types=1);

namespace App\Modules\Tours\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Planning\Jobs\RecalculateTourRouteJob;
use App\Modules\Resources\Exceptions\NotEligible;
use App\Modules\Resources\Services\Eligibility;
use App\Modules\Tours\DTOs\CreateTourStopData;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Models\TourStop;
use App\Modules\Tours\Services\TourScopeGuard;
use App\Shared\Support\AuditContext;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Crée un arrêt **et ses services** dans la même transaction.
 *
 * `TourStop "1" *-- "1..*" TourStopService` : un arrêt sans service n'existe
 * pas au modèle. La création est donc atomique — jamais un arrêt vide en base,
 * même transitoirement, même si l'écriture des services échoue.
 *
 * Chaque service planifié doit venir d'une commande de la même organisation que
 * la tournée : planifier le service d'un autre transporteur mettrait une
 * prestation étrangère dans la feuille de route du chauffeur.
 *
 * Chaque service actif doit trouver sur la tournée les aptitudes que sa
 * prestation exige (422 sur `services.{i}.orderServiceId`).
 */
final readonly class CreateTourStopAction
{
    public function __construct(
        private TourScopeGuard $guard,
        private WriteAuditLog $audit,
        private RecalculateTourTotals $totals,
        private Eligibility $eligibility,
    ) {}

    public function execute(Tour $tour, CreateTourStopData $data, AuditContext $context): TourStop
    {
        $orderServices = [];
        foreach ($data->services as $index => $service) {
            $orderServices[$index] = $this->guard->orderService(
                $service->orderServiceId,
                $tour->organization_id,
                "services.{$index}.orderServiceId",
            );
        }

        $stop = DB::transaction(function () use ($tour, $data, $orderServices, $context): TourStop {
            // Tournée verrouillée avant de lire ses porteurs : un retrait concurrent
            // (remorque, équipier, engin) attend la fin de la création.
            $locked = Tour::whereKey($tour->id)->lockForUpdate()->firstOrFail();
            $verdicts = $this->eligibility->forServices(new Collection(array_values($orderServices)), $locked);
            foreach ($orderServices as $index => $orderService) {
                if ($data->services[$index]->isActiveAssignment) {
                    NotEligible::unless($verdicts[$orderService->id], "services.{$index}.orderServiceId");
                }
            }

            $stop = TourStop::create($data->toAttributes($tour->id));

            foreach ($data->services as $service) {
                $created = $stop->services()->create($service->toAttributes($stop->id));

                $this->audit->execute(
                    $context->organizationId,
                    $context->user,
                    'tour_stop_service.created',
                    $created,
                    null,
                    $created->only(['tour_stop_id', 'order_service_id', 'sequence_within_stop', 'status']),
                    null,
                    $context->ipAddress,
                );
            }

            $this->audit->execute(
                $context->organizationId,
                $context->user,
                'tour_stop.created',
                $stop,
                null,
                $stop->only(['tour_id', 'address_id', 'sequence', 'status']),
                null,
                $context->ipAddress,
            );

            return $stop;
        });

        $this->totals->execute($tour);
        // La geometrie de la tournee a change : l'itineraire connu decrit
        // un ordre qui n'existe plus. Le calcul part en file, apres la
        // transaction, pour ne pas faire attendre le geste.
        RecalculateTourRouteJob::dispatch($tour->id)->afterCommit();

        return $stop;
    }
}
