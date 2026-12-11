<?php

declare(strict_types=1);

namespace App\Modules\Receptions\Services;

use App\Modules\Receptions\Actions\CheckReceptionPackage;
use App\Modules\Receptions\Models\ExceptionalCreation;
use App\Modules\Receptions\Models\Reception;
use App\Modules\Receptions\Models\ReceptionException;
use Illuminate\Validation\ValidationException;

/**
 * Les contrôles communs aux créations exceptionnelles : motif obligatoire,
 * réception ouverte (verrouillée), et colis inconnu signalé qui se résout par la
 * création. Appelé dans la transaction de l'Action.
 */
final class ExceptionalCreationGuard
{
    /** Outcome de l'écart 2 que pose une création exceptionnelle. */
    public const string OUTCOME = 'exceptional_creation';

    public const int REASON_MIN = 3;

    public function reason(?string $reason): string
    {
        $reason = trim((string) $reason);

        if (mb_strlen($reason) < self::REASON_MIN) {
            throw ValidationException::withMessages(['reason' => ['Le motif de la création exceptionnelle est obligatoire.']]);
        }

        return $reason;
    }

    /** Verrouille la réception et refuse une réception clôturée. */
    public function openReception(Reception $reception): Reception
    {
        $locked = Reception::whereKey($reception->id)->lockForUpdate()->firstOrFail();

        if (in_array($locked->status, CheckReceptionPackage::CLOSED, true)) {
            throw ValidationException::withMessages(['reception' => ['Cette réception est clôturée : rouvrez-la avant toute création exceptionnelle.']]);
        }

        return $locked;
    }

    /**
     * Le colis inconnu signalé dans cette réception que la création résout : ouvert,
     * ou déjà traité « création exceptionnelle à faire » sans création encore faite.
     * Le code signalé doit être celui du colis.
     */
    public function reportedUnknown(Reception $reception, ?string $exceptionId, string $barcode, string $field = 'barcode'): ?ReceptionException
    {
        if ($exceptionId === null || $exceptionId === '') {
            return null;
        }

        $exception = ReceptionException::where('reception_id', $reception->id)->whereKey($exceptionId)->lockForUpdate()->first();

        if ($exception === null) {
            $this->fail('Ce signalement de colis inconnu est introuvable dans la réception.');
        }
        if (! $exception->isOpen() && $exception->resolution !== self::OUTCOME) {
            $this->fail('Ce signalement a déjà été traité autrement.');
        }
        if (ExceptionalCreation::where('reception_exception_id', $exception->id)->exists()) {
            $this->fail('Ce signalement a déjà donné lieu à une création exceptionnelle.');
        }
        if ($exception->code !== $barcode) {
            throw ValidationException::withMessages([$field => ["Le code du colis doit être celui signalé ({$exception->code})."]]);
        }

        return $exception;
    }

    private function fail(string $message): never
    {
        throw ValidationException::withMessages(['receptionExceptionId' => [$message]]);
    }
}
