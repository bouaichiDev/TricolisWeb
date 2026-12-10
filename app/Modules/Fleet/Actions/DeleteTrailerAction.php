<?php

declare(strict_types=1);

namespace App\Modules\Fleet\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Fleet\Models\Trailer;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;

/**
 * Supprime une remorque.
 *
 * Le refus d'une remorque attelée à une tournée (`TrailerStillInUse`, 409)
 * s'ajoute avec la table `tour_trailers`.
 */
final readonly class DeleteTrailerAction
{
    public function __construct(private WriteAuditLog $audit) {}

    public function execute(Trailer $trailer, AuditContext $context): void
    {
        DB::transaction(function () use ($trailer, $context): void {
            $this->audit->execute(
                $context->organizationId,
                $context->user,
                'trailer.deleted',
                $trailer,
                $trailer->only(['provider_id', 'trailer_type_id', 'code', 'registration_number', 'coupling_type', 'status']),
                null,
                null,
                $context->ipAddress,
            );

            $trailer->delete();
        });
    }
}
