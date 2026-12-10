<?php

declare(strict_types=1);

namespace App\Modules\Fleet\Actions;

use App\Modules\Agencies\Services\DepotScopeGuard;
use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Fleet\DTOs\CreateTrailerData;
use App\Modules\Fleet\Models\Trailer;
use App\Modules\Providers\Services\ProviderScopeGuard;
use App\Modules\Resources\Services\CharacteristicVersions;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;

/**
 * Crée une remorque de l'organisation active, fournie ou non par un tiers.
 *
 * Le type et le fournisseur éventuel sont revérifiés contre l'organisation
 * active : les identifiants du client ne sont jamais crus sur parole.
 */
final readonly class CreateTrailerAction
{
    public function __construct(
        private ProviderScopeGuard $guard,
        private WriteAuditLog $audit,
        private DepotScopeGuard $depots,
        private CharacteristicVersions $versions,
    ) {}

    public function execute(CreateTrailerData $data, AuditContext $context): Trailer
    {
        $this->guard->trailerType($data->trailerTypeId, $context->organizationId);

        if ($data->providerId !== null) {
            $this->guard->provider($data->providerId, $context->organizationId);
        }

        $this->depots->homeDepots($data->startDepotId, $data->endDepotId, $context->organizationId);

        return DB::transaction(function () use ($data, $context): Trailer {
            $trailer = Trailer::create($data->toAttributes($context->organizationId));

            $this->versions->record($trailer, $context->user);
            $this->audit->execute(
                $context->organizationId,
                $context->user,
                'trailer.created',
                $trailer,
                null,
                $trailer->only(['organization_id', 'provider_id', 'trailer_type_id', 'code', 'registration_number', 'coupling_type', 'status', 'start_depot_id', 'end_depot_id']),
                null,
                $context->ipAddress,
            );

            return $trailer;
        });
    }
}
