<?php

declare(strict_types=1);

namespace App\Modules\Receptions\Services;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Receptions\Actions\ResolveReceptionException;
use App\Modules\Receptions\Enums\ExceptionalCreationKind;
use App\Modules\Receptions\Models\ExceptionalCreation;
use App\Modules\Receptions\Models\Reception;
use App\Modules\Receptions\Models\ReceptionException;
use App\Shared\Support\AuditContext;
use Illuminate\Database\Eloquent\Model;

/**
 * Écrit la trace d'une création exceptionnelle (`exceptional_creations`), son
 * audit dédié, et résout le colis inconnu signalé qu'elle traite — par
 * `ResolveReceptionException`, dans la même transaction que l'appelant.
 */
final readonly class ExceptionalCreationRecorder
{
    public function __construct(private WriteAuditLog $audit, private ResolveReceptionException $resolve) {}

    /**
     * @param  array<string, mixed>  $details
     * @param  array<string, string>|null  $transport
     */
    public function record(
        ExceptionalCreationKind $kind,
        string $auditAction,
        Reception $reception,
        Model $subject,
        string $reason,
        AuditContext $context,
        array $details = [],
        ?array $transport = null,
        ?ReceptionException $exception = null,
    ): ExceptionalCreation {
        if ($exception?->isOpen() === true) {
            $this->resolve->execute($exception, ExceptionalCreationGuard::OUTCOME, $reason, $context);
        }

        $creation = new ExceptionalCreation;
        $creation->forceFill([
            'organization_id' => $reception->organization_id, 'reception_id' => $reception->id, 'kind' => $kind,
            'subject_type' => $subject->getMorphClass(), 'subject_id' => (string) $subject->getKey(), 'reason' => $reason,
            'incoming_transport' => $transport, 'details' => $details === [] ? null : $details,
            'reception_exception_id' => $exception?->id, 'created_by' => $context->user?->id,
        ])->save();

        $this->audit->execute($context->organizationId, $context->user, $auditAction, $subject, null, [
            'receptionId' => $reception->id, 'reason' => $reason, 'exceptionalCreationId' => $creation->id,
            'receptionExceptionId' => $exception?->id, 'incomingTransport' => $transport, ...$details,
        ], null, $context->ipAddress);

        return $creation;
    }
}
