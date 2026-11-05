<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Packages;

use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Packages\ListPackageAnomaliesRequest;
use App\Http\Requests\Api\V1\Packages\SearchAnomalyPackagesRequest;
use App\Http\Resources\Api\V1\Packages\PackageAnomalyDetailResource;
use App\Http\Resources\Api\V1\Packages\PackageAnomalyResource;
use App\Modules\PackageAnomalies\Models\PackageAnomaly;
use App\Modules\PackageAnomalies\Queries\PackageAnomalyListQuery;
use App\Modules\PackageAnomalies\Services\AnomalyLocations;
use App\Modules\PackageAnomalies\Services\AnomalySettings;
use App\Modules\PackageAnomalies\Services\RegularizationSettlement;
use App\Modules\Packages\Models\Package;
use App\Modules\Stock\Models\StockLocation;
use App\Shared\Http\Responses\ApiResponse;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;

/**
 * Colis introuvables et anomalies, en lecture. Les gestes sont à `PackageAnomalyActionController`.
 *
 * Une anomalie d'une autre organisation n'existe pas : 404, jamais 403.
 */
class PackageAnomalyController extends Controller
{
    /**
     * Lister les anomalies de l'organisation.
     *
     * Permission requise : `packages.view_anomalies`. Recherche `search` (code-barres,
     * référence, numéro de commande) ; filtres `status`, `type`, `source`, `depotId`,
     * `tourId`, `from` et `to` (date d'ouverture) ; pagination `page`, `perPage`.
     */
    public function index(ListPackageAnomaliesRequest $request, PackageAnomalyListQuery $query): JsonResponse
    {
        $organizationId = $this->requireOrganizationId();
        $this->authorize('viewAny', [PackageAnomaly::class, $organizationId]);

        return ApiResponse::paginated($query->paginate($request, $organizationId)
            ->through(static fn (PackageAnomaly $anomaly) => new PackageAnomalyResource($anomaly)));
    }

    /**
     * Les statuts, types et états constatés en vigueur.
     *
     * Permission requise : `packages.view_anomalies`.
     */
    public function settings(AnomalySettings $settings): JsonResponse
    {
        $organizationId = $this->requireOrganizationId();
        $this->authorize('viewAny', [PackageAnomaly::class, $organizationId]);

        return ApiResponse::ok($settings->all($organizationId));
    }

    /**
     * Chercher un colis de l'organisation pour y ouvrir une anomalie.
     *
     * Permission requise : `packages.manage_anomalies`. La recherche de colis n'existait que
     * commande par commande : celle-ci porte sur toute l'organisation, vingt résultats au plus.
     */
    public function packages(SearchAnomalyPackagesRequest $request): JsonResponse
    {
        $organizationId = $this->requireOrganizationId();
        $this->authorize('create', [PackageAnomaly::class, $organizationId]);

        $packages = PackageAnomalyListQuery::search(Package::query(), trim((string) $request->validated('search')))
            ->whereHas('order', static fn (Builder $order) => $order->where('organization_id', $organizationId))
            ->with(['order:id,order_number,customer_id', 'order.customer:id,name', 'currentAnomaly'])->orderBy('barcode')->limit(20)->get();

        return ApiResponse::ok($packages->map(static fn (Package $package): array => [
            'id' => $package->id, 'barcode' => $package->barcode, 'reference' => $package->reference, 'description' => $package->description,
            'orderNumber' => $package->order?->order_number, 'customerName' => $package->order?->customer?->name, 'hasOpenAnomaly' => $package->currentAnomaly !== null,
        ])->values()->all());
    }

    /**
     * Consulter une anomalie : historique, enquête, stock et régularisation.
     *
     * Permission requise : `packages.view_anomalies`, et non `audit.view` : qui instruit une
     * anomalie voit ce qui est arrivé à ce colis, sans ouvrir tout le journal de l'organisation.
     * Une anomalie en attente dont plus aucune demande n'est à trancher se règle à cette lecture.
     */
    public function show(PackageAnomaly $packageAnomaly, RegularizationSettlement $settlement): JsonResponse
    {
        $this->guard($packageAnomaly);
        $this->authorize('view', $packageAnomaly);
        $settlement->heal($packageAnomaly);

        return ApiResponse::ok(new PackageAnomalyDetailResource(self::loaded($packageAnomaly)));
    }

    /**
     * Les emplacements où ranger le colis retrouvé : ceux, ouverts, de son dépôt.
     *
     * Permission requise : `packages.manage_anomalies` ou `packages.reintegrate_anomalies`.
     */
    public function locations(PackageAnomaly $packageAnomaly): JsonResponse
    {
        $this->guard($packageAnomaly);
        $this->authorize('chooseLocation', $packageAnomaly);

        return ApiResponse::ok(AnomalyLocations::of($packageAnomaly)->orderBy('location_code')->get(['id', 'location_code'])
            ->map(static fn (StockLocation $location): array => ['id' => $location->id, 'code' => $location->location_code])->values()->all());
    }

    /** Toutes les relations du détail. */
    public static function loaded(PackageAnomaly $anomaly): PackageAnomaly
    {
        return $anomaly->load([...PackageAnomalyListQuery::RELATIONS, 'stockLocation:id,location_code', 'notes.author:id,first_name,last_name']);
    }

    private function guard(PackageAnomaly $anomaly): void
    {
        abort_unless($anomaly->organization_id === $this->requireOrganizationId(), 404, 'Anomalie introuvable.');
    }
}
