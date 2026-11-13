<?php

declare(strict_types=1);

namespace App\Modules\Receptions\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Receptions\Models\ReceptionException;
use App\Modules\Receptions\Support\ExceptionCodes;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Traite une exception « colis inconnu » au back-office : colis d'une autre
 * réception, rejeté et renvoyé au fournisseur, ou création exceptionnelle à faire
 * (la décision seule ; `CreateExceptionalPackage` et `LinkPackageExceptionally`
 * posent cette issue eux-mêmes quand ils résolvent le signalement). Une fois : une exception
 * traitée ne se retraite pas. Audit `reception_exception.resolved` (de → vers).
 */
final readonly class ResolveReceptionException
{
    public function __construct(private WriteAuditLog $audit) {}

    public function execute(ReceptionException $exception, string $outcome, ?string $note, AuditContext $context): ReceptionException
    {
        if (! in_array($outcome, ExceptionCodes::outcomes(), true)) {
            throw ValidationException::withMessages(['outcome' => ['Issue de traitement inconnue.']]);
        }
        $note = $note === null || trim($note) === '' ? null : trim($note);

        return DB::transaction(function () use ($exception, $outcome, $note, $context): ReceptionException {
            $locked = ReceptionException::whereKey($exception->id)->lockForUpdate()->firstOrFail();

            if (! $locked->isOpen()) {
                throw ValidationException::withMessages(['outcome' => ['Cette exception a déjà été traitée.']]);
            }

            $before = $locked->only(['status', 'resolution']);
            $locked->forceFill([
                'status' => ExceptionCodes::statusFor($outcome), 'resolution' => $outcome, 'resolution_note' => $note,
                'resolved_by' => $context->user?->id, 'resolved_at' => now(),
            ])->save();
            $this->audit->execute($context->organizationId, $context->user, 'reception_exception.resolved', $locked, $before,
                ['status' => $locked->status, 'resolution' => $outcome, 'note' => $note], null, $context->ipAddress);

            return $locked;
        });
    }
}
