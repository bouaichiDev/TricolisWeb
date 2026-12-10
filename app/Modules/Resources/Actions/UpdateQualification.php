<?php

declare(strict_types=1);

namespace App\Modules\Resources\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Resources\Models\Qualification;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Renomme une aptitude ou change son statut. Le code, la nature, la cible, le
 * niveau maximal et l'unité sont figés : des attributions s'y réfèrent. Une
 * aptitude système est figée en entier, le schéma s'y réfère par son code.
 */
final readonly class UpdateQualification
{
    public function __construct(private WriteAuditLog $audit) {}

    /** @param  array{name?: string, status?: string}  $data */
    public function execute(Qualification $qualification, array $data, AuditContext $context): Qualification
    {
        if ($qualification->is_system) {
            throw ValidationException::withMessages([
                'qualification' => ['Une aptitude système ne peut pas être modifiée.'],
            ]);
        }

        return DB::transaction(function () use ($qualification, $data, $context): Qualification {
            $old = $qualification->toArray();
            $qualification->update($data);

            $this->audit->execute($context->organizationId, $context->user, 'qualification.updated', $qualification, $old, $qualification->toArray(), null, $context->ipAddress);

            return $qualification;
        });
    }
}
