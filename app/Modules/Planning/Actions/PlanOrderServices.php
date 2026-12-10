<?php

declare(strict_types=1);

namespace App\Modules\Planning\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Orders\Enums\OrderServiceStatus;
use App\Modules\Orders\Models\OrderService;
use App\Modules\Planning\Jobs\RecalculateTourRouteJob;
use App\Modules\Planning\Services\DepotLoadingFirst;
use App\Modules\Planning\Services\PlanningEligibility;
use App\Modules\Planning\Services\PlanningLoadings;
use App\Modules\Planning\Services\RequirementScreening;
use App\Modules\Planning\Services\StopGrouping;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Models\TourStopService;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;

/**
 * Fait entrer des services dans une tournée, d'un seul geste.
 *
 * **Un appel, pas un par service.** Glisser une commande de huit services ne
 * doit pas produire huit requêtes : la moitié pourrait réussir, l'autre échouer,
 * et la tournée resterait à mi-chemin sans que personne sache où.
 *
 * **Les éligibles passent, les autres sont nommés.** C'est la règle retenue le
 * 26 août 2026 face au §42 : un service déjà livré ne doit pas empêcher de
 * planifier le reste de sa commande. Chaque refus rend son motif, en code, que
 * l'interface traduit.
 *
 * **Une seule affectation active par service.** Les lignes sont verrouillées le
 * temps de la transaction : deux planificateurs visant le même service au même
 * instant ne peuvent pas l'affecter deux fois.
 *
 * **Les chargements au dépôt ouvrent la tournée.** Un arrêt à l'adresse du
 * dépôt qui ne porte que des chargements passe en tête, quel que soit l'ordre
 * dans lequel on a glissé les commandes : on charge avant de partir.
 *
 * **Les exigences des prestations sont tenues.** Un service dont la tournée ne
 * réunit pas les aptitudes (motif `missing_qualification`, avec `missing`)
 * n'entre pas ; le reste est planifié.
 */
final readonly class PlanOrderServices
{
    public function __construct(
        private PlanningEligibility $eligibility,
        private StopGrouping $grouping,
        private TourTotals $totals,
        private WriteAuditLog $audit,
        private PlanningLoadings $loadings,
        private DepotLoadingFirst $depotFirst,
        private RequirementScreening $requirements,
    ) {}

    /**
     * @param  list<string>  $orderServiceIds
     * @return array{planned: list<string>, rejected: list<array{orderServiceId: string, reason: string, missing?: list<array<string, string>>}>}
     */
    public function execute(Tour $tour, array $orderServiceIds, AuditContext $context): array
    {
        if ($orderServiceIds === []) {
            return ['planned' => [], 'rejected' => []];
        }

        return DB::transaction(function () use ($tour, $orderServiceIds, $context): array {
            // La tournee d'abord, les services ensuite : ses porteurs (vehicule,
            // remorques, equipage) ne changent pas pendant le controle des
            // exigences. Meme ordre que les autres gestes sur la tournee.
            Tour::whereKey($tour->id)->lockForUpdate()->firstOrFail();

            // Verrouillees ensemble : entre le controle d'eligibilite et
            // l'ecriture, un autre planificateur pourrait prendre le meme
            // service.
            $services = OrderService::whereIn('id', $orderServiceIds)
                ->lockForUpdate()
                ->get()
                ->keyBy('id');

            $planned = [];
            $rejected = [];
            $eligible = [];

            foreach ($orderServiceIds as $id) {
                $service = $services->get($id);

                if ($service === null) {
                    $rejected[] = ['orderServiceId' => $id, 'reason' => 'not_found'];

                    continue;
                }

                $refusal = $this->eligibility->refusalFor($service);

                if ($refusal !== null) {
                    $rejected[] = ['orderServiceId' => $id, 'reason' => $refusal];

                    continue;
                }

                $eligible[] = $service;
            }

            // Les exigences des prestations (hayon, habilitation…) : un service
            // que la tournee ne peut pas rendre est refuse avec ce qui manque.
            [$eligible, $rejected] = $this->requirements->screen($tour, $eligible, $rejected);

            // Les chargements manquants **avant** d'ecrire : une commande dont
            // le chargement ne peut pas etre cree est refusee entiere, plutot
            // que de laisser sa livraison seule dans la tournee.
            [$eligible, $rejected] = $this->loadings->complete($tour, $eligible, $rejected);

            foreach ($eligible as $service) {
                $this->assign($tour, $service);
                $planned[] = $service->id;
            }

            if ($planned !== []) {
                $this->depotFirst->promote($tour);
                $this->totals->recalculate($tour);

                $this->audit->execute(
                    $context->organizationId,
                    $context->user,
                    'tour.services_planned',
                    $tour,
                    null,
                    ['planned' => $planned, 'rejected' => array_column($rejected, 'reason')],
                    null,
                    $context->ipAddress,
                );

                // La composition a change : l'itineraire connu decrit un ordre
                // qui n'existe plus. Le calcul part en file, apres la
                // transaction, pour ne pas faire attendre le depot.
                RecalculateTourRouteJob::dispatch($tour->id)->afterCommit();
            }

            return ['planned' => $planned, 'rejected' => $rejected];
        });
    }

    /** Pose le service sur son arrêt, et le marque planifié. */
    private function assign(Tour $tour, OrderService $service): void
    {
        $stop = $this->grouping->stopFor($tour, $service);

        $position = (int) TourStopService::where('tour_stop_id', $stop->id)
            ->max('sequence_within_stop') + 1;

        TourStopService::create([
            'tour_stop_id' => $stop->id,
            'order_service_id' => $service->id,
            'sequence_within_stop' => $position,
            'is_active_assignment' => true,
            // Pendant une composition, l'affectation attend d'etre confirmee :
            // les colonnes ne doivent pas montrer un plan a moitie fait.
            'confirmed_at' => $tour->locked_by === null ? now() : null,
            'status' => 'planned',
        ]);

        $service->forceFill(['status' => OrderServiceStatus::PLANNED->value])->save();
    }
}
