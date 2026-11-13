<?php

declare(strict_types=1);

namespace App\Modules\Receptions\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Receptions\Models\Reception;
use App\Modules\Receptions\Models\ReceptionException;
use App\Modules\Receptions\Models\ReceptionPackage;
use App\Modules\Receptions\Support\ExceptionCodes;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Signale un code scanné qui n'appartient pas à la réception (« colis inconnu »).
 * N'écrit qu'une exception : jamais de colis, de lien ni de réception. Idempotent
 * par réception et par code tant que l'exception est ouverte : un second signalement
 * rend la première, sans rien réécrire. Un code de la réception se constate, il ne
 * se signale pas. Audit `reception_exception.reported`.
 *
 * La réception est déjà verrouillée par l'appelant.
 */
final readonly class ReportReceptionException
{
    public function __construct(private WriteAuditLog $audit) {}

    /**
     * @return array{exception: ReceptionException, created: bool}
     */
    public function execute(Reception $reception, string $code, ?string $comment, AuditContext $context): array
    {
        $code = trim($code);
        $comment = $comment === null || trim($comment) === '' ? null : trim($comment);

        return DB::transaction(function () use ($reception, $code, $comment, $context): array {
            if (in_array($reception->status, CheckReceptionPackage::CLOSED, true)) {
                throw ValidationException::withMessages(['receptionId' => ['Cette réception est clôturée : signalez le colis au responsable.']]);
            }
            if (ReceptionPackage::where('reception_id', $reception->id)->whereHas('package', static fn ($package) => $package->where('barcode', $code))->exists()) {
                throw ValidationException::withMessages(['code' => ['Ce colis fait partie de la réception : constatez-le.']]);
            }

            $open = ReceptionException::where('reception_id', $reception->id)->where('code', $code)
                ->where('status', ExceptionCodes::open())->lockForUpdate()->first();
            if ($open !== null) {
                return ['exception' => $open, 'created' => false];
            }

            $exception = new ReceptionException;
            $exception->forceFill([
                'organization_id' => $reception->organization_id, 'reception_id' => $reception->id, 'code' => $code, 'comment' => $comment,
                'status' => ExceptionCodes::open(), 'reported_by' => $context->user?->id, 'reported_at' => now(),
            ])->save();
            $this->audit->execute($context->organizationId, $context->user, 'reception_exception.reported', $exception, null,
                ['receptionId' => $reception->id, 'code' => $code, 'comment' => $comment], null, $context->ipAddress);

            return ['exception' => $exception, 'created' => true];
        });
    }
}
