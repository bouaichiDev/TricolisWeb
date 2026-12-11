<?php

declare(strict_types=1);

namespace App\Modules\Retention\Services;

use App\Modules\Claims\Models\Claim;
use App\Modules\Identity\Models\User;
use App\Modules\Mobile\Models\MobileOperation;
use App\Modules\Organizations\Models\OrganizationUser;
use App\Modules\PackageAnomalies\Models\PackageAnomaly;
use App\Modules\Packages\Models\Package;
use App\Modules\Receptions\Models\Reception;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Models\TourReturn;
use App\Shared\Database\MorphMap;
use Illuminate\Database\Eloquent\Builder;

/**
 * Ce qu'un gel peut viser, et qui peut le poser : une entité qui existe dans cette organisation (un gel sur une faute de frappe ne
 * protégerait rien, sans le dire), et un membre de l'organisation.
 */
final class RetentionHoldTargets
{
    /** @var list<string> Ce que nomment le journal et l'audit. */
    public const array TYPES = [
        MorphMap::TOUR, MorphMap::PACKAGE, MorphMap::CLAIM, MorphMap::PACKAGE_ANOMALY, MorphMap::TOUR_RETURN,
        MorphMap::USER, MorphMap::MOBILE_OPERATION, MorphMap::RECEPTION,
    ];

    public static function exists(string $organizationId, string $type, string $id): bool
    {
        $owned = static fn (string $model): bool => $model::where('organization_id', $organizationId)->whereKey($id)->exists();

        return match ($type) {
            MorphMap::TOUR => $owned(Tour::class),
            MorphMap::CLAIM => $owned(Claim::class),
            MorphMap::PACKAGE_ANOMALY => $owned(PackageAnomaly::class),
            MorphMap::TOUR_RETURN => $owned(TourReturn::class),
            MorphMap::MOBILE_OPERATION => $owned(MobileOperation::class),
            MorphMap::RECEPTION => $owned(Reception::class),
            MorphMap::PACKAGE => Package::whereKey($id)->whereHas('order', static fn (Builder $order) => $order->where('organization_id', $organizationId))->exists(),
            MorphMap::USER => OrganizationUser::where('organization_id', $organizationId)->where('user_id', $id)->exists(),
            default => false,
        };
    }

    /** Le membre de l'organisation désigné par son adresse ou son identifiant. */
    public static function author(string $organizationId, string $reference): ?User
    {
        $user = User::where('email', $reference)->orWhere('id', $reference)->first();

        return $user !== null && OrganizationUser::where('organization_id', $organizationId)->where('user_id', $user->id)->exists() ? $user : null;
    }
}
