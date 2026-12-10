<?php

declare(strict_types=1);

namespace App\Modules\Resources\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Resources\Models\Qualification;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;

/**
 * Renomme une aptitude ou change son statut. Le code, la nature, la cible, le
 * niveau maximal et l'unité sont figés : des attributions s'y réfèrent. Une
 * aptitude système peut être renommée ou désactivée, jamais supprimée.
 */
final readonly class UpdateQualification
{
    public function __construct(private WriteAuditLog $audit) {}

    /** @param  array{name?: string, status?: string}  $data */
    public function execute(Qualification $qualification, array $data, AuditContext $context): Qualification
    {
        return DB::transaction(function () use ($qualification, $data, $context): Qualification {
            $old = $qualification->toArray();
            $qualification->update($data);

            $this->audit->execute($context->organizationId, $context->user, 'qualification.updated', $qualification, $old, $qualification->toArray(), null, $context->ipAddress);

            return $qualification;
        });
    }
}
