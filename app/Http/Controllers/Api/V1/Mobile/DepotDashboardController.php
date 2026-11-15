<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Mobile;

use App\Http\Controllers\Controller;
use App\Modules\Mobile\Dashboard\DashboardPeriod;
use App\Modules\Mobile\Dashboard\DepotDashboard;
use App\Modules\Mobile\Services\CurrentMobileContext;
use App\Modules\Mobile\Services\MobileAccess;
use App\Modules\Organizations\Support\OrganizationClock;
use App\Shared\Http\Responses\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

/**
 * `GET mobile/depots/{depot}/dashboard` : le tableau de bord d'un dépôt servi au compte (jamais plusieurs dépôts
 * mêlés), pour l'espace Dépôt. Période : `today`, `yesterday`, `7d`, ou `custom` avec `from` et `to`.
 */
class DepotDashboardController extends Controller
{
    public function show(Request $request, string $depot, CurrentMobileContext $context, DepotDashboard $dashboard): JsonResponse
    {
        if (! $context->can(MobileAccess::DEPOT)) {
            throw new AccessDeniedHttpException('Votre compte n’ouvre pas l’espace Dépôt.');
        }
        if (! in_array($depot, $context->depotIds(), true)) {
            throw new NotFoundHttpException('Dépôt introuvable.');
        }

        $data = $request->validate([
            'period' => ['sometimes', 'string', Rule::in(DashboardPeriod::KINDS)],
            'from' => ['required_if:period,custom', 'nullable', 'date_format:Y-m-d'],
            'to' => ['required_if:period,custom', 'nullable', 'date_format:Y-m-d'],
        ]);
        $timezone = OrganizationClock::timezoneOf($context->membership()->loadMissing('organization')->organization);
        $period = DashboardPeriod::of($data['period'] ?? 'today', $timezone, $data['from'] ?? null, $data['to'] ?? null);

        return ApiResponse::ok($dashboard->for($context->organizationId(), $depot, $period));
    }
}
