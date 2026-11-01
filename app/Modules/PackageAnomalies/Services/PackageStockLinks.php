<?php

declare(strict_types=1);

namespace App\Modules\PackageAnomalies\Services;

use App\Modules\Packages\Models\Package;
use App\Modules\Packages\Models\PackageOrderLine;
use App\Modules\Stock\Services\OrderStockPlanner;

/**
 * Comment un colis touche le stock comptable. Il n'y a pas de lien direct : un colis
 * répartit des lignes de commande (`package_order_lines`), une ligne issue du catalogue
 * désigne un article de stock du client (`stock_items.catalog_item_id`). La chaîne est
 * celle d'`OrderStockPlanner`, relue ici plutôt que réécrite. Trois états par ligne :
 *
 * - `untracked` : hors catalogue, ou article non entreposé : un colis transporté pour
 *   un client, sans stock tenu ici. Aucun mouvement ne peut exister ;
 * - `consumed` : la confirmation de la commande a déjà sorti la ligne du stock
 *   (`ConsumeOrderStock`) : la perdre n'a plus rien à retirer, un second mouvement la
 *   compterait deux fois ;
 * - `tracked` : la commande n'est pas encore confirmée, la ligne n'est donc pas sortie à ce titre.
 *   Le solde compte encore cette marchandise, sauf ce qu'une correction approuvée a déjà retiré
 *   (`RegularizationLedger`) : c'est ce qui reste qu'une régularisation doit corriger.
 */
final readonly class PackageStockLinks
{
    public const string UNTRACKED = 'untracked';

    public const string CONSUMED = 'consumed';

    public const string TRACKED = 'tracked';

    public function __construct(private OrderStockPlanner $planner) {}

    /**
     * @return list<array{orderLineId: string, articleCode: string|null, name: string|null, quantity: string, state: string, stockItemId: string|null}>
     */
    public function lines(Package $package): array
    {
        $allocations = PackageOrderLine::where('package_id', $package->id)->orderBy('id')->get();
        if ($allocations->isEmpty()) {
            return [];
        }
        $plan = collect($this->planner->plan($package->order()->firstOrFail()))->keyBy('orderLineId');

        return $allocations->map(static function (PackageOrderLine $allocation) use ($plan): array {
            $line = $plan->get($allocation->order_line_id);
            $state = match ($line['state'] ?? null) {
                'untracked', null => self::UNTRACKED,
                'consumed' => self::CONSUMED,
                default => self::TRACKED,
            };

            return [
                'orderLineId' => $allocation->order_line_id, 'articleCode' => $line['articleCode'] ?? null, 'name' => $line['name'] ?? null,
                'quantity' => (string) $allocation->quantity, 'state' => $state, 'stockItemId' => $line['stockItemId'] ?? null,
            ];
        })->values()->all();
    }
}
