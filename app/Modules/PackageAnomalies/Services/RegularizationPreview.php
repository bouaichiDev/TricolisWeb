<?php

declare(strict_types=1);

namespace App\Modules\PackageAnomalies\Services;

use App\Modules\PackageAnomalies\Models\PackageAnomaly;
use App\Modules\PackageAnomalies\Support\AnomalyCodes;

/**
 * Ce que le geste « régulariser » fera, dit avant ce geste irréversible, par les règles mêmes qu'il
 * appliquera (`RegularizationPlan`) : `request`, une demande de correction part en approbation ;
 * `final`, il n'y a rien à corriger et la décision est définitive. Par article, avec sa cause :
 * `corrects`, `settled` (déjà corrigé par ce colis), `no_balance`, `consumed`, `untracked`.
 */
final readonly class RegularizationPreview
{
    public const string REQUEST = 'request';

    public const string FINAL = 'final';

    public function __construct(private PackageStockLinks $links, private RegularizationPlan $plan) {}

    /**
     * @return array{outcome: string, refusal: string|null, articles: list<array<string, string|null>>}|null
     */
    public function of(PackageAnomaly $anomaly): ?array
    {
        if ($anomaly->status !== AnomalyCodes::investigating()) {
            return null;
        }

        $package = $anomaly->package;
        $lines = $this->links->lines($package);
        $planned = collect($this->plan->for($package, $lines))->keyBy(static fn (array $correction): string => $correction['item']->id);
        $left = $this->plan->remaining($package, $lines)->pluck('quantity', 'orderLineId');

        $articles = array_map(static function (array $line) use ($planned, $left): array {
            $correction = $planned->get((string) $line['stockItemId']);
            $cause = match (true) {
                $line['state'] !== PackageStockLinks::TRACKED => $line['state'],
                ! $left->has($line['orderLineId']) => 'settled',
                $correction === null => 'no_balance',
                default => 'corrects',
            };

            return [
                'orderLineId' => $line['orderLineId'], 'stockItemId' => $line['stockItemId'], 'articleCode' => $line['articleCode'], 'name' => $line['name'],
                'quantity' => $cause === 'corrects' ? $left->get($line['orderLineId']) : $line['quantity'],
                'effect' => $cause === 'corrects' ? self::REQUEST : self::FINAL, 'cause' => $cause,
                'onHand' => $cause === 'corrects' ? $correction['onHand'] : null, 'target' => $cause === 'corrects' ? $correction['target'] : null,
            ];
        }, $lines);

        return [
            'outcome' => $planned->isNotEmpty() ? self::REQUEST : self::FINAL,
            'refusal' => $this->plan->refusal($package)?->getMessage(),
            'articles' => $articles,
        ];
    }
}
