<?php

declare(strict_types=1);

namespace App\Modules\Resources\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Resources\Exceptions\QualificationInUse;
use App\Modules\Resources\Models\Qualification;
use App\Modules\Resources\Models\ServiceRequirement;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Supprime une aptitude : refusé en 422 pour une aptitude système, en 409
 * (`QualificationInUse`) tant qu'une ressource la détient ou qu'une prestation
 * l'exige.
 */
final readonly class DeleteQualification
{
    public function __construct(private WriteAuditLog $audit) {}

    public function execute(Qualification $qualification, AuditContext $context): void
    {
        if ($qualification->is_system) {
            throw ValidationException::withMessages([
                'qualification' => ['Une aptitude système ne peut pas être supprimée.'],
            ]);
        }

        DB::transaction(function () use ($qualification, $context): void {
            // Verrou : une attribution ou une exigence posée en parallèle (sa clé
            // étrangère attend ce verrou) ne passe pas entre le contrôle et la suppression.
            $locked = Qualification::whereKey($qualification->id)->lockForUpdate()->firstOrFail();

            if ($locked->grants()->exists()) {
                throw QualificationInUse::byGrants();
            }

            if (ServiceRequirement::where('qualification_id', $locked->id)->exists()) {
                throw QualificationInUse::byRequirements();
            }

            $this->audit->execute($context->organizationId, $context->user, 'qualification.deleted', $qualification, $qualification->toArray(), null, null, $context->ipAddress);

            $qualification->delete();
        });
    }
}
