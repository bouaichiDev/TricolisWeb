<?php

declare(strict_types=1);

namespace App\Modules\Planning\Services;

use App\Modules\Orders\Models\Order;
use App\Modules\Orders\Models\OrderService;
use App\Modules\Organizations\Models\Organization;
use App\Modules\Planning\Actions\EnsureLoadingService;
use App\Modules\Resources\Services\Eligibility;
use App\Modules\Tours\Models\Tour;

/**
 * Les chargements qu'une planification doit ajouter, ou les commandes qu'elle
 * doit refuser faute de pouvoir les charger. Extrait de `PlanOrderServices`.
 *
 * Le chargement à créer passe aussi les exigences de sa prestation : si la
 * tournée ne les réunit pas, la commande entière est refusée
 * (`missing_qualification`, avec `missing`), comme pour un dépôt manquant.
 */
final readonly class PlanningLoadings
{
    public function __construct(
        private EnsureLoadingService $loading,
        private Eligibility $eligibility,
    ) {}

    /**
     * Ajoute les chargements manquants, ou refuse les commandes qui n'en
     * peuvent pas avoir.
     *
     * L'option est par organisation : celle qui ne l'active pas garde le
     * comportement d'avant, où une livraison se planifie seule.
     *
     * Le refus porte sur **toute la commande**, pas sur le seul chargement
     * absent : planifier la livraison en annonçant que le chargement a échoué
     * laisserait une tournée qu'on croit complète et qui ne l'est pas.
     *
     * @param  list<OrderService>  $eligible
     * @param  list<array<string, mixed>>  $rejected
     * @return array{0: list<OrderService>, 1: list<array<string, mixed>>}
     */
    public function complete(Tour $tour, array $eligible, array $rejected): array
    {
        if ($eligible === []) {
            return [$eligible, $rejected];
        }

        $organization = Organization::find($tour->organization_id);

        if ($organization === null || ! $this->loading->isEnabled($organization)) {
            return [$eligible, $rejected];
        }

        $orders = Order::whereIn('id', array_unique(array_map(
            static fn (OrderService $service): string => $service->order_id,
            $eligible,
        )))->with('packages')->get();

        // Une seule fois pour toute la fournee : le motif ne depend que de la
        // tournee et de l'organisation, pas de la commande.
        $refusal = $this->loading->refusalFor($tour, $organization);
        $missing = $refusal === null ? $this->eligibility->forCatalogService(
            (string) $this->loading->serviceId($organization), 'chargement', $tour,
        )->missing : [];
        $refusal = $missing === [] ? $refusal : RequirementScreening::REASON;
        $refused = [];

        foreach ($orders as $order) {
            if ($this->loading->alreadyCarried($order, $organization)) {
                continue;
            }

            if ($refusal !== null) {
                $refused[] = $order->id;

                continue;
            }

            $eligible[] = $this->loading->create($tour, $order, $organization);
        }

        if ($refused === []) {
            return [$eligible, $rejected];
        }

        foreach ($eligible as $service) {
            if (in_array($service->order_id, $refused, true)) {
                $rejected[] = ['orderServiceId' => $service->id, 'reason' => (string) $refusal]
                    + ($missing === [] ? [] : ['missing' => $missing]);
            }
        }

        return [
            array_values(array_filter(
                $eligible,
                static fn (OrderService $service): bool => ! in_array($service->order_id, $refused, true),
            )),
            $rejected,
        ];
    }
}
