<?php

declare(strict_types=1);

namespace App\Modules\Receptions\Services;

use App\Modules\PackageAnomalies\Actions\OpenPackageAnomaly;
use App\Modules\PackageAnomalies\Models\PackageAnomaly;
use App\Modules\PackageAnomalies\Support\AnomalyCodes;
use App\Modules\Receptions\Models\Reception;
use App\Modules\Receptions\Models\ReceptionPackage;
use App\Modules\Receptions\Support\DamageCauses;
use App\Shared\Support\AuditContext;

/**
 * La suite donnée à un colis constaté endommagé à la réception (écart 3) : une anomalie
 * « endommagé » (source `reception`), ouverte dans la transaction du constat.
 *
 * Idempotente par colis et par type (`OpenPackageAnomaly`) : reconstater le colis, ou
 * rejouer l'opération hors ligne, rend l'anomalie déjà ouverte, sans doublon. Comme toute
 * anomalie, elle ne touche **jamais** au stock comptable. Un colis manquant n'en ouvre pas :
 * jamais reçu, ce n'est pas une perte du dépôt ; la clôture partielle en garde la trace.
 * Aucune réclamation ne naît ici : elle reste au back-office.
 */
final readonly class ReceptionDamageAnomaly
{
    public function __construct(private OpenPackageAnomaly $open) {}

    public function open(Reception $reception, ReceptionPackage $link, ?string $causeCode, AuditContext $context): PackageAnomaly
    {
        return $this->open->execute(
            $link->package_id, AnomalyCodes::damaged(), PackageAnomaly::SOURCE_RECEPTION,
            self::reason($reception, $causeCode, $link->comment), $context, ['depot_id' => $reception->depot_id],
        );
    }

    /** « Constat de réception IKEA-45879 : Écrasé. Carton enfoncé » : la cause, puis le commentaire de l'agent. */
    public static function reason(Reception $reception, ?string $causeCode, ?string $comment): string
    {
        $said = array_filter([$causeCode === null ? null : DamageCauses::label($causeCode), $comment], static fn (?string $part): bool => $part !== null && $part !== '');

        return 'Constat de réception '.$reception->displayNumber().' : '.implode('. ', $said);
    }
}
