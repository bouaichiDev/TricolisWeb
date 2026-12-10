<?php

declare(strict_types=1);

namespace App\Modules\Resources\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Resources\Models\Qualification;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;

/** Crée une aptitude propre à l'organisation (jamais une aptitude système). */
final readonly class CreateQualification
{
    public function __construct(private WriteAuditLog $audit) {}

    /** @param  array{code: string, name: string, kind: string, target: string, maxLevel?: int|null, valueUnitId?: string|null, status?: string}  $data */
    public function execute(array $data, AuditContext $context): Qualification
    {
        return DB::transaction(function () use ($data, $context): Qualification {
            $qualification = Qualification::create([
                'organization_id' => $context->organizationId,
                'code' => $data['code'],
                'name' => $data['name'],
                'kind' => $data['kind'],
                'target' => $data['target'],
                'max_level' => $data['maxLevel'] ?? null,
                'value_unit_id' => $data['valueUnitId'] ?? null,
                'is_system' => false,
                'status' => $data['status'] ?? 'active',
            ]);

            $this->audit->execute($context->organizationId, $context->user, 'qualification.created', $qualification, null, $qualification->toArray(), null, $context->ipAddress);

            return $qualification;
        });
    }
}
