<?php

declare(strict_types=1);

namespace App\Modules\Receptions\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Receptions\DTOs\CheckReceptionPackageData;
use App\Modules\Receptions\Enums\ReceptionCondition;
use App\Modules\Receptions\Enums\ReceptionPresence;
use App\Modules\Receptions\Exceptions\ReceptionConflict;
use App\Modules\Receptions\Models\Reception;
use App\Modules\Receptions\Models\ReceptionPackage;
use App\Modules\Receptions\Services\ReceptionDamageAnomaly;
use App\Modules\Receptions\Support\DamageCauses;
use App\Modules\Receptions\Support\RefusalCauses;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Constate un colis **déjà lié** à la réception : présent ou manquant, intact
 * ou endommagé. Ne crée jamais de colis, de commande ni de lien : un code qui
 * n'est pas dans la réception est refusé, sans dire à qui il appartient.
 *
 * La réception (déjà verrouillée par l'appelant) puis le lien sont relus sous
 * verrou. Une version périmée — ou un scan sans version sur un colis déjà
 * constaté autrement — lève un conflit ; le même constat rejoué ne réécrit rien. Le premier constat fait passer la réception « en cours ».
 *
 * Endommagé : une cause codée (`receptions.damage_causes`) et, si elle ne suffit pas ou
 * manque, un commentaire ; une anomalie « endommagé » s'ouvre dans la même transaction
 * (`ReceptionDamageAnomaly`, sans doublon), sans effet sur le stock comptable.
 * Manquant : aucune anomalie, le colis n'a jamais été reçu.
 * Refusé : présenté mais non accepté. Motif écrit obligatoire, code de `receptions.refusal_causes`
 * quand la liste existe ; aucune anomalie (le colis repart), le colis n'entre pas au dépôt. Le droit
 * `receptions.refuse` est vérifié par l'appelant.
 */
final readonly class CheckReceptionPackage
{
    public const array CLOSED = ['closed', 'partial'];

    public function __construct(private WriteAuditLog $audit, private ReceptionDamageAnomaly $damage) {}

    public function execute(Reception $reception, CheckReceptionPackageData $data, AuditContext $context): ReceptionPackage
    {
        return DB::transaction(function () use ($reception, $data, $context): ReceptionPackage {
            if (in_array($reception->status, self::CLOSED, true)) {
                $this->fail('status', 'Cette réception est clôturée : rouvrez-la pour corriger un constat.');
            }

            $this->guardCoherence($data);
            $link = $this->link($reception, $data);

            // Le même constat rejoué (double envoi, reprise après coupure) ne
            // réécrit rien, quelle que soit la version qu'il portait.
            if ($link->status === 'checked' && $link->presence === $data->presence && $link->condition === $data->condition && $link->comment === $data->comment) {
                return $link;
            }

            // Version périmée, ou scan sans version sur un colis déjà constaté
            // autrement : conflit, jamais d'écrasement. Corriger un constat se
            // fait en connaissance de cause, avec la version vue.
            if ($data->expectedVersion !== null ? $data->expectedVersion !== $link->version : $link->status === 'checked') {
                throw new ReceptionConflict($link);
            }

            $before = $link->only(['presence', 'condition', 'comment', 'status']);
            $link->forceFill([
                'presence' => $data->presence, 'condition' => $data->condition, 'comment' => $data->comment, 'status' => 'checked',
                'checked_by' => $context->user?->id, 'checked_at' => now(), 'version' => $link->version + 1,
            ])->save();

            if ($reception->status === 'expected') {
                $reception->forceFill(['status' => 'in_progress', 'version' => $reception->version + 1])->save();
            }

            $anomaly = $data->condition === ReceptionCondition::DAMAGED ? $this->damage->open($reception, $link, $data->causeCode, $context) : null;

            $after = $link->only(['presence', 'condition', 'comment', 'status']) + array_filter(
                ['entryMode' => $data->entryMode, 'causeCode' => $data->causeCode, 'anomalyId' => $anomaly?->id], static fn (?string $value): bool => $value !== null,
            );
            $this->audit->execute($context->organizationId, $context->user, 'reception_package.checked', $link, $before, $after, null, $context->ipAddress);

            return $link;
        });
    }

    private function guardCoherence(CheckReceptionPackageData $data): void
    {
        if ($data->presence === ReceptionPresence::EXPECTED) {
            $this->fail('presence', 'Indiquez si le colis est reçu ou manquant.');
        }

        if ($data->presence === ReceptionPresence::MISSING && $data->condition !== ReceptionCondition::UNKNOWN) {
            $this->fail('condition', 'Un colis manquant n’a pas d’état constaté.');
        }

        if ($data->presence === ReceptionPresence::RECEIVED && $data->condition === ReceptionCondition::UNKNOWN) {
            $this->fail('condition', 'Indiquez si le colis reçu est intact ou endommagé.');
        }

        if ($data->condition === ReceptionCondition::REFUSED) {
            $this->guardRefusal($data);

            return;
        }

        if ($data->causeCode !== null && ! DamageCauses::known($data->causeCode)) {
            $this->fail('causeCode', 'Cause de dommage inconnue.');
        }

        if ($data->causeCode !== null && $data->condition !== ReceptionCondition::DAMAGED) {
            $this->fail('causeCode', 'Une cause de dommage ne se donne qu’à un colis endommagé.');
        }

        // Une cause codée suffit, sauf celle qui ne dit rien (« Autre ») ; sans cause, le commentaire décrit le dommage.
        if ($data->condition === ReceptionCondition::DAMAGED && $data->comment === null && ($data->causeCode === null || DamageCauses::requiresComment($data->causeCode))) {
            $this->fail('comment', 'Décrivez le dommage constaté.');
        }
    }

    private function guardRefusal(CheckReceptionPackageData $data): void
    {
        if ($data->comment === null || mb_strlen($data->comment) < 3) {
            $this->fail('comment', 'Indiquez le motif du refus.');
        }

        if ($data->causeCode !== null && ! RefusalCauses::known($data->causeCode)) {
            $this->fail('causeCode', 'Motif de refus inconnu.');
        }

        if ($data->causeCode === null && RefusalCauses::codes() !== []) {
            $this->fail('causeCode', 'Choisissez le motif du refus.');
        }
    }

    private function link(Reception $reception, CheckReceptionPackageData $data): ReceptionPackage
    {
        $query = ReceptionPackage::where('reception_id', $reception->id);
        $query = $data->receptionPackageId !== null
            ? $query->whereKey($data->receptionPackageId)
            : $query->whereHas('package', static fn ($package) => $package->where('barcode', (string) $data->packageBarcode));

        return $query->lockForUpdate()->first()
            ?? $this->fail('packageBarcode', 'Ce colis n’appartient pas à cette réception.');
    }

    private function fail(string $field, string $message): never
    {
        throw ValidationException::withMessages([$field => [$message]]);
    }
}
