<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Resources;

use App\Http\Controllers\Api\V1\Concerns\BuildsAuditContext;
use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Resources\ListHandlingEquipmentRequest;
use App\Http\Requests\Api\V1\Resources\StoreHandlingEquipmentRequest;
use App\Http\Requests\Api\V1\Resources\UpdateHandlingEquipmentRequest;
use App\Http\Resources\Api\V1\Resources\HandlingEquipmentResource;
use App\Modules\Resources\Actions\CreateHandlingEquipment;
use App\Modules\Resources\Actions\DeleteHandlingEquipment;
use App\Modules\Resources\Actions\UpdateHandlingEquipment;
use App\Modules\Resources\Exceptions\HandlingEquipmentStillInUse;
use App\Modules\Resources\Models\HandlingEquipment;
use App\Shared\Http\Responses\ApiResponse;
use App\Shared\Support\InputMapper;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Engins de manutention de l'organisation active. */
class HandlingEquipmentController extends Controller
{
    use BuildsAuditContext;

    /**
     * Lister les engins.
     *
     * Permission requise : `handling_equipment.view`. Recherche sur `code` et
     * `name` ; filtres `handlingTypeId`, `depotId` et `status`.
     */
    public function index(ListHandlingEquipmentRequest $request): JsonResponse
    {
        $organizationId = $this->requireOrganizationId();
        $this->authorize('viewAny', [HandlingEquipment::class, $organizationId]);

        $query = HandlingEquipment::inOrganization($organizationId)->with('handlingType:id,code,name')->orderBy('code');

        if ($request->filled('search')) {
            $search = $request->validated('search');
            $query->where(fn ($q) => $q->where('code', 'like', "%{$search}%")->orWhere('name', 'like', "%{$search}%"));
        }

        foreach (['handlingTypeId' => 'handling_type_id', 'depotId' => 'depot_id', 'status' => 'status'] as $input => $column) {
            if ($request->filled($input)) {
                $query->where($column, $request->validated($input));
            }
        }

        $paginator = $query->paginate((int) $request->validated('perPage', 15));

        return ApiResponse::paginated($paginator->through(fn (HandlingEquipment $e) => new HandlingEquipmentResource($e)));
    }

    /**
     * Créer un engin.
     *
     * Permission requise : `handling_equipment.create`. Le type et le dépôt
     * éventuel doivent appartenir à l'organisation active.
     */
    public function store(StoreHandlingEquipmentRequest $request, CreateHandlingEquipment $action): JsonResponse
    {
        $organizationId = $this->requireOrganizationId();
        $this->authorize('create', [HandlingEquipment::class, $organizationId]);

        $equipment = $action->execute(
            InputMapper::map($request->validated(), StoreHandlingEquipmentRequest::MAPPING),
            $this->auditContext($request, $organizationId),
        );

        return ApiResponse::created(new HandlingEquipmentResource($equipment->fresh()->load('handlingType')));
    }

    /**
     * Consulter un engin.
     *
     * Permission requise : `handling_equipment.view`. Un engin hors périmètre renvoie 404.
     */
    public function show(HandlingEquipment $handlingEquipment): JsonResponse
    {
        $this->guardScope($handlingEquipment);
        $this->authorize('view', $handlingEquipment);

        return ApiResponse::ok(new HandlingEquipmentResource($handlingEquipment->load('handlingType')));
    }

    /**
     * Modifier un engin.
     *
     * Permission requise : `handling_equipment.update`.
     */
    public function update(UpdateHandlingEquipmentRequest $request, HandlingEquipment $handlingEquipment, UpdateHandlingEquipment $action): JsonResponse
    {
        $organizationId = $this->guardScope($handlingEquipment);
        $this->authorize('update', $handlingEquipment);

        $updated = $action->execute(
            $handlingEquipment,
            InputMapper::map($request->validated(), StoreHandlingEquipmentRequest::MAPPING),
            $this->auditContext($request, $organizationId),
        );

        return ApiResponse::ok(new HandlingEquipmentResource($updated->load('handlingType')));
    }

    /**
     * Supprimer un engin.
     *
     * Permission requise : `handling_equipment.delete`. Refusé en 409 s'il est
     * embarqué sur une tournée.
     *
     * @response 204
     */
    public function destroy(Request $request, HandlingEquipment $handlingEquipment, DeleteHandlingEquipment $action): JsonResponse
    {
        $organizationId = $this->guardScope($handlingEquipment);
        $this->authorize('delete', $handlingEquipment);

        try {
            $action->execute($handlingEquipment, $this->auditContext($request, $organizationId));
        } catch (HandlingEquipmentStillInUse $exception) {
            return ApiResponse::error($exception->getMessage(), 409);
        }

        return ApiResponse::noContent();
    }

    private function guardScope(HandlingEquipment $equipment): string
    {
        $organizationId = $this->requireOrganizationId();
        abort_unless($equipment->organization_id === $organizationId, 404, 'Engin introuvable.');

        return $organizationId;
    }
}
