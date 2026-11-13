<?php

declare(strict_types=1);

namespace App\Modules\Receptions\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Receptions\DTOs\CloseJustification;
use App\Modules\Receptions\Models\Reception;
use App\Modules\Receptions\Models\ReceptionPackage;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;

/**
 * Clôture une réception : complète si chaque colis a été constaté, partielle
 * sinon — et seulement sur demande explicite. Clôturer fige les constats ; ce
 * n'est **pas** une entrée en stock.
 *
 * La clôture partielle est exceptionnelle : droit distinct (`receptions.close_partial`,
 * vérifié par l'appelant, appliqué ici sous verrou), motif obligatoire et, depuis
 * l'application, signature de l'agent. L'audit `reception.closed` garde le motif, le
 * nombre et la liste des colis non constatés. La clôture complète ne change pas.
 */
final readonly class CloseReception
{
    public function __construct(private WriteAuditLog $audit) {}

    public function execute(Reception $reception, bool $partial, AuditContext $context, ?CloseJustification $justification = null): Reception
    {
        return DB::transaction(function () use ($reception, $partial, $context, $justification): Reception {
            $locked = Reception::whereKey($reception->id)->lockForUpdate()->firstOrFail();

            if (in_array($locked->status, CheckReceptionPackage::CLOSED, true)) {
                return $locked;
            }

            $unchecked = ReceptionPackage::with('package:id,barcode')->where('reception_id', $locked->id)->where('status', 'pending')->orderBy('id')->get();
            $pending = $unchecked->count();

            if ($pending > 0 && ! $partial) {
                throw ValidationException::withMessages(['partial' => [
                    "{$pending} colis n’ont pas été constatés : confirmez une clôture partielle ou terminez le constat.",
                ]]);
            }

            $after = ['pending' => $pending];
            if ($pending > 0) {
                $justification ??= new CloseJustification;
                $this->guardPartial($justification);
                $after += [
                    'reason' => $justification->trimmedReason(),
                    'signatureDocumentId' => $justification->signatureDocumentId,
                    'uncheckedPackages' => $unchecked->map(static fn (ReceptionPackage $link): array => ['id' => $link->id, 'barcode' => $link->package?->barcode])->all(),
                ];
            }

            $before = $locked->only(['status']);
            $locked->forceFill([
                'status' => $pending > 0 ? 'partial' : 'closed', 'closed_at' => now(), 'closed_by' => $context->user?->id, 'version' => $locked->version + 1,
            ])->save();
            $this->audit->execute($context->organizationId, $context->user, 'reception.closed', $locked, $before, ['status' => $locked->status, ...$after], null, $context->ipAddress);

            return $locked;
        });
    }

    private function guardPartial(CloseJustification $justification): void
    {
        if (! $justification->partialAllowed) {
            throw new AccessDeniedHttpException('Vous n’avez pas le droit de clôturer partiellement une réception.');
        }

        $min = (int) config('receptions.close.reason_min', 3);
        if (mb_strlen((string) $justification->trimmedReason()) < $min) {
            throw ValidationException::withMessages(['reason' => ["Indiquez le motif de la clôture partielle ({$min} caractères au moins)."]]);
        }

        if ($justification->signatureRequired && $justification->signatureDocumentId === null) {
            throw ValidationException::withMessages(['signatureSha256' => ['Signez la clôture partielle.']]);
        }
    }
}
