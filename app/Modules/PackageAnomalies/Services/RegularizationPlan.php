<?php

declare(strict_types=1);

namespace App\Modules\PackageAnomalies\Services;

use App\Modules\Mobile\Sync\ReturnCodes;
use App\Modules\Orders\Models\OrderServicePackage;
use App\Modules\PackageAnomalies\Exceptions\PackageAnomalyConflict;
use App\Modules\Packages\Models\Package;
use App\Modules\Stock\Exceptions\StockConflict;
use App\Modules\Stock\Models\StockBalance;
use App\Modules\Stock\Models\StockItem;
use App\Modules\Stock\Models\StockLocation;
use App\Shared\Support\Money;
use Illuminate\Support\Collection;
use RuntimeException;

/**
 * Ce qu'une régularisation doit demander au stock : par article encore compté au solde
 * (`tracked`), ce qui reste du colis une fois déduit ce qui a déjà été approuvé, ligne par
 * ligne ; l'emplacement et la quantité cible.
 *
 * L'emplacement : celui du colis si son solde couvre la quantité, le seul où l'article
 * est présent sinon ; à défaut, aucun : la demande porte sur tout l'article et le valideur
 * choisit (règle existante de l'approbation). La cible ne descend jamais sous zéro : un
 * solde déjà plus bas que le colis est corrigé à zéro, le valideur lit l'écart dans la
 * demande. Un article sans aucun solde n'a rien à retirer.
 */
final readonly class RegularizationPlan
{
    public function __construct(private RegularizationLedger $ledger) {}

    /**
     * Ce qui interdit de décider maintenant : un colis livré n'est pas perdu, il se résout « retrouvé » ;
     * une demande du même colis attend déjà, et les deux compteraient le même colis.
     */
    public function refusal(Package $package): ?RuntimeException
    {
        return match (true) {
            $this->isDelivered($package->id) => PackageAnomalyConflict::delivered(),
            $this->ledger->hasPendingRequest($package->id) => StockConflict::adjustmentAlreadyPending(),
            default => null,
        };
    }

    public function isDelivered(string $packageId): bool
    {
        return OrderServicePackage::where('package_id', $packageId)->where('status', ReturnCodes::all()['delivered'])->exists();
    }

    /**
     * @param  list<array{orderLineId: string, stockItemId: string|null, state: string, quantity: string}>  $lines  `PackageStockLinks::lines`
     * @return list<array{item: StockItem, location: StockLocation|null, onHand: string, quantity: string, target: string, lines: list<array{orderLineId: string, quantity: string}>}>
     */
    public function for(Package $package, array $lines): array
    {
        $plan = [];

        foreach ($this->remaining($package, $lines)->groupBy('stockItemId') as $itemId => $group) {
            $quantity = $group->reduce(static fn (string $sum, array $line): string => Money::add($sum, $line['quantity']), '0');
            $balances = StockBalance::where('stock_item_id', $itemId)->orderBy('id')->get();
            $total = $balances->reduce(static fn (string $sum, StockBalance $balance): string => Money::add($sum, (string) $balance->quantity), '0');
            if (bccomp($total, '0', 3) <= 0) {
                continue;
            }
            $balance = $this->balanceFor($package, $balances, $quantity);
            $onHand = $balance === null ? $total : (string) $balance->quantity;
            $plan[] = [
                'item' => StockItem::findOrFail($itemId), 'location' => $balance?->stockLocation()->first(), 'onHand' => Money::round($onHand, 3), 'quantity' => Money::round($quantity, 3),
                'target' => bccomp($onHand, $quantity, 3) >= 0 ? Money::round(Money::subtract($onHand, $quantity), 3) : '0.000',
                'lines' => $group->map(static fn (array $line): array => ['orderLineId' => $line['orderLineId'], 'quantity' => $line['quantity']])->values()->all(),
            ];
        }

        return $plan;
    }

    /**
     * Les lignes suivies dont il reste quelque chose à retirer, quantité restante à l'appui.
     *
     * @param  list<array{orderLineId: string, stockItemId: string|null, state: string, quantity: string}>  $lines
     * @return Collection<int, array{orderLineId: string, stockItemId: string|null, state: string, quantity: string}>
     */
    public function remaining(Package $package, array $lines): Collection
    {
        $approved = $this->ledger->approvedByLine($package->id);

        return collect($lines)->where('state', PackageStockLinks::TRACKED)
            ->map(static fn (array $line): array => [...$line, 'quantity' => Money::round(Money::subtract($line['quantity'], $approved[$line['orderLineId']] ?? '0'), 3)])
            ->filter(static fn (array $line): bool => bccomp($line['quantity'], '0', 3) > 0)->values();
    }

    /**
     * @param  Collection<int, StockBalance>  $balances
     */
    private function balanceFor(Package $package, Collection $balances, string $quantity): ?StockBalance
    {
        $here = $balances->firstWhere('stock_location_id', $package->current_stock_location_id);
        if ($here !== null && bccomp((string) $here->quantity, $quantity, 3) >= 0) {
            return $here;
        }

        return $balances->count() === 1 ? $balances->first() : null;
    }
}
