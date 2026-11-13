<?php

declare(strict_types=1);

namespace App\Modules\Planning\Actions;

use App\Modules\Tours\Actions\RecalculateTourTotals;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Services\TourLoad;
use Illuminate\Support\Facades\DB;

/**
 * Recompte ce qu'une tournée transporte.
 *
 * Poids, volume et colis viennent de {@see TourLoad}, comme dans
 * {@see RecalculateTourTotals} : quel que soit le
 * dernier appelé, le résultat est le même.
 *
 * Les colonnes existent depuis la Phase 3 et sont restées à zéro : personne ne
 * les remplissait. Une tournée annoncée sans poids ni colis ne dit rien à qui
 * la prend en charge, et fausse tout contrôle de capacité.
 *
 * **Seules les affectations actives comptent.** Un service replanifié ailleurs
 * laisse derrière lui une affectation historique — la compter ferait porter à
 * cette tournée des colis qu'elle n'emporte plus.
 *
 * Les distances ne sont pas touchées ici : elles viennent du calcul
 * d'itinéraire, qui a son propre déclencheur.
 *
 * **Rien n'est recalculé tant que la tournée est réservée.** C'est ce qui
 * empêche une composition en cours de transparaître dans les colonnes : le
 * contenu y est filtré sur `locked_at`, et les totaux, eux, restent à leur
 * dernière valeur confirmée.
 */
final readonly class TourTotals
{
    public function __construct(private TourLoad $load) {}

    public function recalculate(Tour $tour): Tour
    {
        // Figés pendant la composition : les colonnes montrent la tournée telle
        // qu'elle était avant qu'on la prenne, et un total qui bougerait
        // trahirait un plan que personne n'a encore confirmé. Ils sont repris
        // au moment où la tournée est rendue.
        if ($tour->locked_by !== null) {
            return $tour;
        }

        // Clients distincts, pas commandes : deux commandes d'un même client ne font qu'un arrêt à servir.
        $customers = DB::table('tour_stop_services')
            ->join('tour_stops', 'tour_stops.id', '=', 'tour_stop_services.tour_stop_id')
            ->join('order_services', 'order_services.id', '=', 'tour_stop_services.order_service_id')
            ->join('orders', 'orders.id', '=', 'order_services.order_id')
            ->where('tour_stops.tour_id', $tour->id)
            ->where('tour_stop_services.is_active_assignment', true)
            ->distinct()->count('orders.customer_id');

        // Poids, volume, colis : la règle unique de {@see TourLoad}.
        $load = $this->load->of($tour);

        $tour->forceFill([
            'total_weight' => $load->weight,
            'total_volume' => $load->volume,
            'total_packages' => $load->packages,
            'total_customers' => $customers,
        ])->save();

        return $tour;
    }
}
