<?php

declare(strict_types=1);

namespace App\Modules\Receptions\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Receptions\Models\Reception;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Rouvre une réception clôturée pour corriger un constat : le motif est
 * obligatoire et audité, la réception repasse « en cours ».
 */
final readonly class ReopenReception
{
    public function __construct(private WriteAuditLog $audit) {}

    public function execute(Reception $reception, string $reason, AuditContext $context): Reception
    {
        $reason = trim($reason);

        if (mb_strlen($reason) < 3) {
            throw ValidationException::withMessages(['reason' => ['Indiquez pourquoi la réception est rouverte.']]);
        }

        return DB::transaction(function () use ($reception, $reason, $context): Reception {
            $locked = Reception::whereKey($reception->id)->lockForUpdate()->firstOrFail();

            if (! in_array($locked->status, CheckReceptionPackage::CLOSED, true)) {
                throw ValidationException::withMessages(['status' => ['Seule une réception clôturée peut être rouverte.']]);
            }

            $before = $locked->only(['status', 'closed_at']);
            $locked->forceFill(['status' => 'in_progress', 'closed_at' => null, 'closed_by' => null, 'version' => $locked->version + 1])->save();
            $this->audit->execute($context->organizationId, $context->user, 'reception.reopened', $locked, $before, ['status' => 'in_progress', 'reason' => $reason], null, $context->ipAddress);

            return $locked;
        });
    }
}
