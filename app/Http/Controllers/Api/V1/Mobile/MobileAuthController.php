<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Mobile;

use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Mobile\MobileLoginRequest;
use App\Modules\Agencies\Models\Depot;
use App\Modules\Mobile\Actions\LoginMobileUser;
use App\Modules\Mobile\Exceptions\MobileLoginRefused;
use App\Modules\Mobile\Services\CurrentMobileContext;
use App\Modules\Mobile\Services\MobileAccess;
use App\Modules\Organizations\Support\OrganizationClock;
use App\Shared\Http\Responses\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Laravel\Sanctum\PersonalAccessToken;

/**
 * Connexion, profil et déconnexion de l'application mobile.
 */
class MobileAuthController extends Controller
{
    public function login(MobileLoginRequest $request, LoginMobileUser $login, CurrentMobileContext $context, MobileAccess $access): JsonResponse
    {
        $session = $login->execute($request, $request->validated());
        $context->set($session['membership'], $session['device'], $access->permissionsFor($session['membership']));

        // Ni dépôt ni tournée : rien à ouvrir, aucun jeton ne reste.
        if ($context->spaces() === []) {
            PersonalAccessToken::findToken($session['token'])?->delete();

            throw MobileLoginRefused::nothingAssigned();
        }

        return ApiResponse::ok(['token' => $session['token'], ...$this->profile($context)]);
    }

    public function me(CurrentMobileContext $context): JsonResponse
    {
        return ApiResponse::ok($this->profile($context));
    }

    /** Révoque le seul jeton de la requête ; l'appareil reste enregistré. */
    public function logout(Request $request): JsonResponse
    {
        $request->user()?->currentAccessToken()?->delete();

        return ApiResponse::noContent();
    }

    /**
     * @return array<string, mixed>
     */
    private function profile(CurrentMobileContext $context): array
    {
        $user = $context->user();
        $driver = $context->driver();
        $membership = $context->membership()->loadMissing('organization');

        return [
            'user' => ['id' => $user->id, 'firstName' => $user->first_name, 'lastName' => $user->last_name, 'email' => $user->email],
            'organization' => ['id' => $membership->organization_id, 'name' => $membership->organization?->name, 'timezone' => OrganizationClock::timezoneOf($membership->organization)],
            'device' => ['id' => $context->device()->id],
            'spaces' => $context->spaces(),
            'depots' => Depot::whereKey($context->depotIds())->orderBy('name')->get(['id', 'name', 'code'])
                ->map(static fn (Depot $depot): array => ['id' => $depot->id, 'name' => $depot->name, 'code' => $depot->code])->values(),
            'driver' => $driver === null ? null : ['id' => $driver->id, 'name' => $driver->name, 'code' => $driver->code],
            'permissions' => array_values(array_filter(
                [MobileAccess::DEPOT, MobileAccess::DRIVER, 'receptions.view', 'receptions.check', 'receptions.refuse', 'receptions.close', 'receptions.close_partial', 'packages.store', 'pallets.manage', 'package_barcodes.manage', 'stock_locations.create', 'stock_locations.update', 'packages.create_exceptional', 'depot_pickups.handover', 'depot_transfers.manage', 'inventory.count', 'inventory.validate', 'tours.prepare', 'tours.receive_returns', 'claims.create'],
                static fn (string $code): bool => $context->can($code),
            )),
        ];
    }
}
