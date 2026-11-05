<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Identity;

use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Identity\ListMobileDevicesRequest;
use App\Http\Resources\Api\V1\Identity\MobileDeviceResource;
use App\Modules\Mobile\Actions\RevokeMobileDevice;
use App\Modules\Mobile\Models\MobileDevice;
use App\Shared\Http\Responses\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

/**
 * Les appareils de l'application mobile enregistrés dans l'organisation active.
 */
class MobileDeviceController extends Controller
{
    /**
     * Lister les appareils de l'organisation, ou d'un membre (`userId`).
     *
     * Permission requise : `mobile_devices.manage`. Filtre `status` (`active`, `revoked`), recherche sur
     * le nom de l'appareil et l'adresse du compte. Les plus récemment vus d'abord.
     */
    public function index(ListMobileDevicesRequest $request): JsonResponse
    {
        $organizationId = $this->requireOrganizationId();
        $this->authorize('viewAny', [MobileDevice::class, $organizationId]);

        $query = MobileDevice::with('user')->where('organization_id', $organizationId)
            ->when($request->validated('userId'), static fn ($devices, string $userId) => $devices->where('user_id', $userId))
            ->when($request->validated('status') === 'active', static fn ($devices) => $devices->whereNull('revoked_at'))
            ->when($request->validated('status') === 'revoked', static fn ($devices) => $devices->whereNotNull('revoked_at'))
            ->when($request->validated('search'), static fn ($devices, string $search) => $devices->where(
                static fn ($found) => $found->where('name', 'like', "%{$search}%")->orWhereHas('user', static fn ($user) => $user->where('email', 'like', "%{$search}%")),
            ))
            ->latest('last_seen_at')->orderBy('id');

        return ApiResponse::paginated($query->paginate($request->getPerPage())->through(static fn (MobileDevice $device) => new MobileDeviceResource($device)));
    }

    /**
     * Révoquer un appareil.
     *
     * Permission requise : `mobile_devices.manage`. Ses jetons sont supprimés, le geste est audité (`mobile_device.revoked`), et
     * l'appareil ne peut plus se reconnecter. Rejouer ne change rien. L'appareil d'une autre organisation répond 404.
     */
    public function revoke(Request $request, MobileDevice $mobileDevice, RevokeMobileDevice $revoke): JsonResponse
    {
        $organizationId = $this->requireOrganizationId();
        if ($mobileDevice->organization_id !== $organizationId) {
            throw new NotFoundHttpException('Ressource introuvable.');
        }
        $this->authorize('revoke', $mobileDevice);

        return ApiResponse::ok(new MobileDeviceResource($revoke->execute($mobileDevice, $request->user(), $request)));
    }
}
