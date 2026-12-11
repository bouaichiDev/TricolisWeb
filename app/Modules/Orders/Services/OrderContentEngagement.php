<?php

declare(strict_types=1);

namespace App\Modules\Orders\Services;

use App\Modules\Receptions\Actions\CheckReceptionPackage;
use Illuminate\Support\Facades\DB;

/**
 * Ce qui, en aval, s'est déjà appuyé sur le contenu d'une commande.
 *
 * Deux questions, posées pour plusieurs commandes à la fois (une liste en
 * affiche vingt-cinq) :
 *
 * - **planifiée** : un de ses services est sur une tournée, affectation
 *   active. Le client ne peut plus ni modifier ni annuler seul : la tournée
 *   construite dessus ne serait pas prévenue ;
 * - **engagée** : un élément de la commande est référencé ailleurs — tournée
 *   (même passée), facture, règlement fournisseur, encaissement déjà déclaré ou validé, colis affecté à une
 *   période, stock réservé, colis constaté en réception ou réception
 *   clôturée, colis réintégré au stock. Réécrire son contenu casserait ces liens, que la
 *   base protège d'ailleurs par des clés `restrict`.
 *
 * Aucune liste de statuts ici : le statut reste l'affaire du `StatusMachine`.
 */
final class OrderContentEngagement
{
    /**
     * @param  array<int, string>  $orderIds
     * @return array<string, true>
     */
    public function planned(array $orderIds): array
    {
        if ($orderIds === []) {
            return [];
        }

        return $this->index(DB::table('tour_stop_services')
            ->join('order_services', 'order_services.id', '=', 'tour_stop_services.order_service_id')
            ->whereIn('order_services.order_id', $orderIds)
            ->where('tour_stop_services.is_active_assignment', true)
            ->distinct()
            ->pluck('order_services.order_id'));
    }

    /**
     * @param  array<int, string>  $orderIds
     * @return array<string, true>
     */
    public function engaged(array $orderIds): array
    {
        if ($orderIds === []) {
            return [];
        }

        $viaServices = fn (string $table) => DB::table($table)
            ->join('order_services', 'order_services.id', '=', "$table.order_service_id")
            ->whereIn('order_services.order_id', $orderIds)
            ->select('order_services.order_id');

        $query = $viaServices('tour_stop_services')
            ->union($viaServices('provider_settlement_lines'))
            ->union(DB::table('order_service_collections')
                ->join('order_services', 'order_services.id', '=', 'order_service_collections.order_service_id')
                ->join('collection_declarations', 'collection_declarations.order_service_collection_id', '=', 'order_service_collections.id')
                ->whereIn('order_services.order_id', $orderIds)
                ->whereIn('collection_declarations.status', [config('collections.declaration_statuses.declared'), config('collections.declaration_statuses.validated')])
                ->select('order_services.order_id'))
            ->union(DB::table('invoice_lines')->whereIn('order_id', $orderIds)->select('order_id'))
            ->union(DB::table('tour_period_assignments')
                ->join('packages', 'packages.id', '=', 'tour_period_assignments.package_id')
                ->whereIn('packages.order_id', $orderIds)
                ->select('packages.order_id'))
            ->union(DB::table('reception_packages')
                ->join('packages', 'packages.id', '=', 'reception_packages.package_id')
                ->join('receptions', 'receptions.id', '=', 'reception_packages.reception_id')
                ->whereIn('packages.order_id', $orderIds)
                ->where(static fn ($engaged) => $engaged->where('reception_packages.status', 'checked')->orWhereIn('receptions.status', CheckReceptionPackage::CLOSED))
                ->select('packages.order_id'))
            ->union(DB::table('package_anomaly_reintegrations')
                ->join('packages', 'packages.id', '=', 'package_anomaly_reintegrations.package_id')
                ->whereIn('packages.order_id', $orderIds)
                ->select('packages.order_id'))
            ->union(DB::table('stock_reservations')
                ->join('order_lines', 'order_lines.id', '=', 'stock_reservations.order_line_id')
                ->whereIn('order_lines.order_id', $orderIds)
                ->select('order_lines.order_id'));

        return $this->index($query->pluck('order_id'));
    }

    /**
     * @param  iterable<int, string>  $ids
     * @return array<string, true>
     */
    private function index(iterable $ids): array
    {
        $set = [];

        foreach ($ids as $id) {
            $set[(string) $id] = true;
        }

        return $set;
    }
}
