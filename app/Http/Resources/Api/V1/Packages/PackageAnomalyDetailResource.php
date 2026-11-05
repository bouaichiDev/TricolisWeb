<?php

declare(strict_types=1);

namespace App\Http\Resources\Api\V1\Packages;

use App\Modules\PackageAnomalies\Models\PackageAnomaly;
use App\Modules\PackageAnomalies\Models\PackageAnomalyNote;
use App\Modules\PackageAnomalies\Services\AnomalyHistory;
use App\Modules\PackageAnomalies\Services\AnomalyStockHold;
use App\Modules\PackageAnomalies\Services\AnomalyStockView;
use App\Modules\PackageAnomalies\Services\AnomalyTransitions;
use App\Modules\PackageAnomalies\Services\RegularizationLedger;
use App\Modules\PackageAnomalies\Services\RegularizationPreview;
use App\Modules\PackageAnomalies\Services\ReintegrationView;
use App\Modules\PackageAnomalies\Support\AnomalyCodes;
use Illuminate\Http\Request;

/**
 * Le détail d'une anomalie : l'histoire du colis, l'enquête, et séparés, le stock disponible,
 * la comptabilité de ses articles et les mouvements de régularisation. `availableActions` dit
 * ce que l'état permet (l'écran y croise les permissions) : `note`, `found`, `regularize`, et sur un colis
 * régularisé encore retenu, `reappear`. `approvedRegularization` : par article, ce que ce colis a déjà
 * retiré du solde, toutes anomalies confondues ; le montant à corriger à la main s'il revient.
 * `regularizeEffect` : ce que le geste « régulariser » ferait, dit avant lui (null hors enquête).
 *
 * @mixin PackageAnomaly
 */
class PackageAnomalyDetailResource extends PackageAnomalyResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        $history = app(AnomalyHistory::class);
        $stock = app(AnomalyStockView::class);

        return [
            ...parent::toArray($request),
            'servicePackageId' => $this->order_service_package_id,
            'stockLocation' => $this->stockLocation === null ? null : ['id' => $this->stockLocation->id, 'code' => $this->stockLocation->location_code],
            'availableActions' => $this->availableActions(),
            'stock' => $stock->stock($this->resource),
            'regularization' => $stock->regularization($this->resource),
            'approvedRegularization' => app(RegularizationLedger::class)->movedByArticle($this->package_id),
            'reintegration' => app(ReintegrationView::class)->of($this->resource),
            'regularizeEffect' => app(RegularizationPreview::class)->of($this->resource),
            'notes' => $this->notes->sortBy([['created_at', 'desc'], ['id', 'desc']])->values()->map(static fn (PackageAnomalyNote $note): array => [
                'id' => $note->id, 'note' => $note->note, 'createdAt' => $note->created_at?->toIso8601String(),
                'author' => $note->author === null ? null : ['id' => $note->author->id, 'name' => $note->author->fullName()],
            ])->all(),
            'returnLines' => $history->returnLines($this->resource),
            'history' => $history->timeline($this->resource),
        ];
    }

    /**
     * @return list<string>
     */
    private function availableActions(): array
    {
        if ($this->resource->isFinal()) {
            return array_values(array_filter([$this->canReappear() ? 'reappear' : null, app(ReintegrationView::class)->of($this->resource)['state'] === ReintegrationView::AVAILABLE ? 'reintegrate' : null]));
        }

        return array_values(array_filter([
            'note', 'found',
            $this->status === AnomalyCodes::investigating() && app(AnomalyTransitions::class)->allows($this->resource, AnomalyCodes::regularized()) ? 'regularize' : null,
        ]));
    }

    /** Le colis reste retenu par cette régularisation, et personne n'a encore dit qu'il était revenu. */
    private function canReappear(): bool
    {
        return $this->status === AnomalyCodes::regularized() && AnomalyStockHold::isRegularizedHeld($this->package_id)
            && ! PackageAnomaly::where('package_id', $this->package_id)->where('anomaly_type', AnomalyCodes::reappeared())->whereIn('status', AnomalyCodes::unresolved())->exists();
    }
}
