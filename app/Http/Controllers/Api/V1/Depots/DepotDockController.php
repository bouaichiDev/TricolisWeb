<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Depots;

use App\Http\Controllers\Api\V1\Concerns\BuildsAuditContext;
use App\Http\Controllers\Controller;
use App\Modules\Agencies\Models\Depot;
use App\Modules\Agencies\Models\DepotDock;
use App\Modules\Audit\Actions\WriteAuditLog;
use App\Shared\Http\Responses\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/**
 * Les quais d'un dépôt (écart 9). Permission `depot_docks.manage`. Un quai ne se supprime pas :
 * il se désactive, les préparations passées gardent leur quai. Création et modification auditées.
 */
class DepotDockController extends Controller
{
    use BuildsAuditContext;

    public function __construct(private readonly WriteAuditLog $audit) {}

    public function index(Depot $depot): JsonResponse
    {
        $this->guard($depot);

        return ApiResponse::ok(DepotDock::where('depot_id', $depot->id)->orderBy('code')->get()->map(self::row(...))->values());
    }

    public function store(Request $request, Depot $depot): JsonResponse
    {
        $organizationId = $this->guard($depot);
        $data = $request->validate([
            'code' => ['required', 'string', 'max:32', Rule::unique('depot_docks', 'code')->where('depot_id', $depot->id)],
            'name' => ['required', 'string', 'max:120'],
        ]);
        $dock = DepotDock::create(['organization_id' => $organizationId, 'depot_id' => $depot->id, 'code' => trim($data['code']), 'name' => trim($data['name']), 'status' => DepotDock::ACTIVE]);
        $context = $this->auditContext($request, $organizationId);
        $this->audit->execute($organizationId, $context->user, 'depot_dock.created', $dock, null, $dock->only(['code', 'name', 'status']), null, $context->ipAddress);

        return ApiResponse::created(self::row($dock));
    }

    public function update(Request $request, Depot $depot, string $dock): JsonResponse
    {
        $organizationId = $this->guard($depot);
        $model = DepotDock::where('depot_id', $depot->id)->whereKey($dock)->firstOr(static fn () => abort(404, 'Quai introuvable.'));
        $data = $request->validate([
            'name' => ['sometimes', 'string', 'max:120'],
            'status' => ['sometimes', 'string', Rule::in([DepotDock::ACTIVE, DepotDock::INACTIVE])],
        ]);
        $before = $model->only(['name', 'status']);
        $model->fill($data)->save();
        $context = $this->auditContext($request, $organizationId);
        $this->audit->execute($organizationId, $context->user, 'depot_dock.updated', $model, $before, $model->only(['name', 'status']), null, $context->ipAddress);

        return ApiResponse::ok(self::row($model));
    }

    /** @return array{id: string, code: string, name: string, status: string} */
    private static function row(DepotDock $dock): array
    {
        return ['id' => $dock->id, 'code' => $dock->code, 'name' => $dock->name, 'status' => $dock->status];
    }

    /** Dépôt de l'organisation active (404 sinon) et droit de gérer ses quais. */
    private function guard(Depot $depot): string
    {
        $organizationId = $this->requireOrganizationId();
        abort_unless($depot->agency?->organization_id === $organizationId, 404, 'Dépôt introuvable.');
        $this->authorize('manageDocks', $depot);

        return $organizationId;
    }
}
