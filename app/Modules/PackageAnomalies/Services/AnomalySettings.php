<?php

declare(strict_types=1);

namespace App\Modules\PackageAnomalies\Services;

use App\Modules\Agencies\Models\Depot;
use App\Modules\PackageAnomalies\Models\PackageAnomaly;
use App\Modules\PackageAnomalies\Support\AnomalyCodes;
use App\Modules\Statuses\Services\StatusLabels;
use App\Modules\Tours\Models\Tour;
use App\Shared\Database\MorphMap;

/**
 * Ce que l'écran lit pour ne rien écrire en dur : statuts (libellés du référentiel, final
 * ou non), types, types ouvrables à la main, états constatés. Les filtres proposent les dépôts
 * et les tournées qui ont une anomalie : ni `depots.view`, ni `tours.view` à demander, et aucune
 * option qui ne mènerait à rien (il n'existe d'ailleurs aucune liste de dépôts de l'organisation).
 */
final readonly class AnomalySettings
{
    public function __construct(private StatusLabels $labels) {}

    /**
     * @return array<string, list<array<string, mixed>>>
     */
    public function all(string $organizationId): array
    {
        $type = static fn (string $code): array => ['code' => $code, 'label' => AnomalyCodes::typeLabel($code)];

        return [
            'statuses' => array_map(fn (string $code): array => $this->status($code), AnomalyCodes::statuses()),
            'types' => array_map($type, AnomalyCodes::types()),
            'manualTypes' => array_map($type, AnomalyCodes::manualTypes()),
            'conditions' => collect((array) config('mobile.returns.conditions'))->map(static fn (string $label, string $code): array => ['code' => $code, 'label' => $label])->values()->all(),
            'depots' => Depot::whereIn('id', PackageAnomaly::where('organization_id', $organizationId)->select('depot_id'))->orderBy('name')->get(['id', 'name'])
                ->map(static fn (Depot $depot): array => ['id' => $depot->id, 'name' => $depot->name])->values()->all(),
            'tours' => Tour::whereIn('id', PackageAnomaly::where('organization_id', $organizationId)->select('tour_id'))->orderByDesc('tour_date')->limit(100)->get(['id', 'tour_number'])
                ->map(static fn (Tour $tour): array => ['id' => $tour->id, 'tourNumber' => $tour->tour_number])->values()->all(),
        ];
    }

    /**
     * @return array{code: string, label: string|null, final: bool}
     */
    public function status(string $code): array
    {
        return ['code' => $code, 'label' => $this->labels->label(MorphMap::PACKAGE_ANOMALY, $code), 'final' => AnomalyCodes::isFinal($code)];
    }
}
