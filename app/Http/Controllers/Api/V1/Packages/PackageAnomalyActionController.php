<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Packages;

use App\Http\Controllers\Api\V1\Concerns\BuildsAuditContext;
use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Packages\AddPackageAnomalyNoteRequest;
use App\Http\Requests\Api\V1\Packages\FoundPackageAnomalyRequest;
use App\Http\Requests\Api\V1\Packages\RegularizePackageAnomalyRequest;
use App\Http\Requests\Api\V1\Packages\ReintegratePackageStockRequest;
use App\Http\Requests\Api\V1\Packages\StorePackageAnomalyRequest;
use App\Http\Resources\Api\V1\Packages\PackageAnomalyDetailResource;
use App\Modules\PackageAnomalies\Actions\AddPackageAnomalyNote;
use App\Modules\PackageAnomalies\Actions\ConfirmPackageAnomalyFound;
use App\Modules\PackageAnomalies\Actions\OpenPackageAnomaly;
use App\Modules\PackageAnomalies\Actions\RegularizePackageAnomaly;
use App\Modules\PackageAnomalies\Actions\ReintegratePackageStock;
use App\Modules\PackageAnomalies\Actions\ReportReappearedPackage;
use App\Modules\PackageAnomalies\Exceptions\PackageAnomalyConflict;
use App\Modules\PackageAnomalies\Models\PackageAnomaly;
use App\Modules\PackageAnomalies\Support\AnomalyCodes;
use App\Modules\Packages\Exceptions\PackageLocationConflict;
use App\Modules\Packages\Models\Package;
use App\Modules\Stock\Exceptions\StockConflict;
use App\Modules\Tours\Exceptions\ServicePackageConflict;
use App\Shared\Http\Responses\ApiResponse;
use Closure;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;

/**
 * Les gestes sur une anomalie. Gérer (ouvrir, noter, retrouver) : `packages.manage_anomalies`.
 * Régulariser : `packages.regularize_anomalies`. Un motif toujours ; un geste qui ne s'applique
 * pas à l'état actuel, ou une version périmée (`version`), répond 409. Aucun de ces gestes ne
 * crée de mouvement de stock : seule l'approbation d'une demande de correction le fait.
 */
class PackageAnomalyActionController extends Controller
{
    use BuildsAuditContext;

    /**
     * Ouvrir une anomalie sur un colis de l'organisation.
     *
     * Permission requise : `packages.manage_anomalies`. Une anomalie non résolue du même
     * type sur ce colis : 409. `reappeared` ne s'ouvre que sur un colis régularisé encore retenu :
     * sinon 409.
     */
    public function store(StorePackageAnomalyRequest $request, OpenPackageAnomaly $open, ReportReappearedPackage $reappeared): JsonResponse
    {
        $organizationId = $this->requireOrganizationId();
        $this->authorize('create', [PackageAnomaly::class, $organizationId]);

        $package = Package::whereKey($request->validated('packageId'))
            ->whereHas('order', static fn (Builder $order) => $order->where('organization_id', $organizationId))->first();
        abort_if($package === null, 404, 'Colis introuvable.');

        $type = (string) $request->validated('type');
        $reason = trim((string) $request->validated('reason'));
        $context = $this->auditContext($request, $organizationId);

        try {
            $anomaly = $type === AnomalyCodes::reappeared()
                ? $reappeared->execute($package, $reason, $context)
                : $open->execute($package->id, $type, PackageAnomaly::SOURCE_MANUAL, $reason, $context);
        } catch (PackageAnomalyConflict $conflict) {
            return ApiResponse::error($conflict->getMessage(), 409);
        }
        if (! $anomaly->wasRecentlyCreated) {
            return ApiResponse::error(PackageAnomalyConflict::alreadyOpen()->getMessage(), 409);
        }

        return ApiResponse::created(new PackageAnomalyDetailResource(PackageAnomalyController::loaded($anomaly)));
    }

    /**
     * Ajouter une note d'enquête ; la première passe l'anomalie en enquête.
     *
     * Permission requise : `packages.manage_anomalies`.
     */
    public function note(AddPackageAnomalyNoteRequest $request, PackageAnomaly $packageAnomaly, AddPackageAnomalyNote $note): JsonResponse
    {
        $organizationId = $this->guard($packageAnomaly);
        $this->authorize('manage', $packageAnomaly);

        return $this->respond(fn (): PackageAnomaly => $note->execute($packageAnomaly, (string) $request->validated('note'), $request->validated('version'), $this->auditContext($request, $organizationId)), 201);
    }

    /**
     * Confirmer que le colis est retrouvé, avec motif et emplacement éventuel.
     *
     * Permission requise : `packages.manage_anomalies`. Une ligne encore attendue au retour
     * passe par la confirmation du dépôt. Colis parti sur une autre tournée, rangé ailleurs : 409.
     */
    public function found(FoundPackageAnomalyRequest $request, PackageAnomaly $packageAnomaly, ConfirmPackageAnomalyFound $found): JsonResponse
    {
        $organizationId = $this->guard($packageAnomaly);
        $this->authorize('manage', $packageAnomaly);

        return $this->respond(fn (): PackageAnomaly => $found->execute($packageAnomaly, (string) $request->validated('reason'), $request->validated('stockLocationId'),
            $request->validated('condition'), $request->validated('version'), $this->auditContext($request, $organizationId)));
    }

    /**
     * Décider de régulariser, avec motif, après enquête.
     *
     * Permission requise : `packages.regularize_anomalies`. Avec du stock à corriger, dépose les
     * demandes de correction (le stock ne change qu'à leur approbation) ; une demande déjà en
     * attente sur l'article, une demande du même colis en attente, ou un colis livré : 409. Sans
     * stock à corriger, la décision est finale (`regularizeEffect` le dit sur le détail).
     */
    public function regularize(RegularizePackageAnomalyRequest $request, PackageAnomaly $packageAnomaly, RegularizePackageAnomaly $regularize): JsonResponse
    {
        $organizationId = $this->guard($packageAnomaly);
        $this->authorize('regularize', $packageAnomaly);

        return $this->respond(fn (): PackageAnomaly => $regularize->execute($packageAnomaly, (string) $request->validated('reason'), $request->validated('version'), $this->auditContext($request, $organizationId)));
    }

    /**
     * Réintégrer au stock un colis retrouvé après une correction approuvée : un mouvement d'entrée par article.
     *
     * Permission requise : `packages.reintegrate_anomalies`. Motif et emplacement obligatoires. Anomalie non
     * retrouvée, colis encore retenu ou livré, rien à réintégrer, déjà réintégré : 409, sans rien écrire.
     */
    public function reintegrate(ReintegratePackageStockRequest $request, PackageAnomaly $packageAnomaly, ReintegratePackageStock $reintegrate): JsonResponse
    {
        $organizationId = $this->guard($packageAnomaly);
        $this->authorize('reintegrate', $packageAnomaly);

        return $this->respond(fn (): PackageAnomaly => $reintegrate->execute($packageAnomaly, (string) $request->validated('reason'), (string) $request->validated('stockLocationId'), $request->validated('version'), $this->auditContext($request, $organizationId)));
    }

    /**
     * @param  Closure(): PackageAnomaly  $gesture
     */
    private function respond(Closure $gesture, int $status = 200): JsonResponse
    {
        try {
            $anomaly = $gesture();
        } catch (PackageAnomalyConflict|StockConflict|ServicePackageConflict|PackageLocationConflict $conflict) {
            return ApiResponse::error($conflict->getMessage(), 409);
        }
        $detail = new PackageAnomalyDetailResource(PackageAnomalyController::loaded($anomaly->fresh()));

        return $status === 201 ? ApiResponse::created($detail) : ApiResponse::ok($detail);
    }

    private function guard(PackageAnomaly $anomaly): string
    {
        $organizationId = $this->requireOrganizationId();
        abort_unless($anomaly->organization_id === $organizationId, 404, 'Anomalie introuvable.');

        return $organizationId;
    }
}
