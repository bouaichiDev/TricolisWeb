<?php

declare(strict_types=1);

namespace App\Modules\Receptions\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Receptions\Models\Reception;
use App\Modules\Receptions\Models\ReceptionPackage;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Clôture une réception : complète si chaque colis a été constaté, partielle
 * sinon — et seulement sur demande explicite. Clôturer fige les constats ; ce
 * n'est **pas** une entrée en stock.
 */
final readonly class CloseReception
{
    public function __construct(private WriteAuditLog $audit) {}

    public function execute(Reception $reception, bool $partial, AuditContext $context): Reception
    {
        return DB::transaction(function () use ($reception, $partial, $context): Reception {
            $locked = Reception::whereKey($reception->id)->lockForUpdate()->firstOrFail();

            if (in_array($locked->status, CheckReceptionPackage::CLOSED, true)) {
                return $locked;
            }

            $pending = ReceptionPackage::where('reception_id', $locked->id)->where('status', 'pending')->count();

            if ($pending > 0 && ! $partial) {
                throw ValidationException::withMessages(['partial' => [
                    "{$pending} colis n’ont pas été constatés : confirmez une clôture partielle ou terminez le constat.",
                ]]);
            }

            $before = $locked->only(['status']);
            $locked->forceFill([
                'status' => $pending > 0 ? 'partial' : 'closed', 'closed_at' => now(), 'closed_by' => $context->user?->id, 'version' => $locked->version + 1,
            ])->save();
            $this->audit->execute($context->organizationId, $context->user, 'reception.closed', $locked, $before, ['status' => $locked->status, 'pending' => $pending], null, $context->ipAddress);

            return $locked;
        });
    }
}
