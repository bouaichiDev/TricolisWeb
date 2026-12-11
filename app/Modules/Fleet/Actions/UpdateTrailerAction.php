<?php

declare(strict_types=1);

namespace App\Modules\Fleet\Actions;

use App\Modules\Agencies\Services\DepotScopeGuard;
use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Fleet\DTOs\UpdateTrailerData;
use App\Modules\Fleet\Models\Trailer;
use App\Modules\Planning\Estimates\RouteEstimateInvalidator;
use App\Modules\Providers\Services\ProviderScopeGuard;
use App\Modules\Resources\Services\CharacteristicVersions;
use App\Modules\Tours\Models\TourTrailer;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;

/**
 * Modifie une remorque.
 *
 * Changer de fournisseur ou de type repasse par les contrôles de la création.
 */
final readonly class UpdateTrailerAction
{
    public function __construct(
        private ProviderScopeGuard $guard,
        private WriteAuditLog $audit,
        private DepotScopeGuard $depots,
        private CharacteristicVersions $versions,
    ) {}

    public function execute(Trailer $trailer, UpdateTrailerData $data, AuditContext $context): Trailer
    {
        $attributes = $data->attributes->all();

        if ($attributes === []) {
            return $trailer;
        }

        if ($data->attributes->get('provider_id') !== null) {
            $this->guard->provider($data->attributes->get('provider_id'), $context->organizationId);
        }

        if ($data->attributes->has('trailer_type_id')) {
            $this->guard->trailerType($data->attributes->get('trailer_type_id'), $context->organizationId);
        }

        $this->depots->homeDepots(
            $data->attributes->get('start_depot_id'),
            $data->attributes->get('end_depot_id'),
            $context->organizationId,
        );

        return DB::transaction(function () use ($trailer, $attributes, $context): Trailer {
            $this->versions->lock($trailer);
            $before = $trailer->only(array_keys($attributes));
            $trailer->update($attributes);
            RouteEstimateInvalidator::tours(TourTrailer::where('trailer_id', $trailer->id)->pluck('tour_id')->all());
            $this->versions->record($trailer, $context->user);
            $after = $trailer->fresh()->only(array_keys($attributes));

            if ($before !== $after) {
                $this->audit->execute(
                    $context->organizationId,
                    $context->user,
                    'trailer.updated',
                    $trailer,
                    $before,
                    $after,
                    null,
                    $context->ipAddress,
                );
            }

            return $trailer->fresh();
        });
    }
}
