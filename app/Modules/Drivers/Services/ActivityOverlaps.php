<?php

declare(strict_types=1);

namespace App\Modules\Drivers\Services;

use App\Modules\Drivers\Models\Driver;
use App\Modules\Drivers\Models\DriverActivity;
use App\Modules\Drivers\Support\ActivityTypes;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Validation\ValidationException;

/**
 * Les règles de non-chevauchement des activités d'un chauffeur, sur leurs
 * heures officielles : une seule activité ouverte par type ; une seule
 * activité exclusive (pause, attente) ouverte à la fois ; une activité ne
 * commence pas pendant une autre, close, qui la gêne (`ActivityTypes`). Pour
 * une heure d'appareil, c'est un signe d'horloge fausse, pas un refus : voir
 * `StartDriverActivity`. Une période saisie au back-office est ordonnée et pas
 * à venir (`assertPeriod`), et ne recouvre rien qui la gêne (`assertFree`).
 *
 * Les déclarations d'un chauffeur passent une à une : sa fiche est verrouillée
 * le temps de la transaction (`lock`) — un verrou sur ses seules activités
 * laisserait passer deux premières déclarations simultanées.
 */
final readonly class ActivityOverlaps
{
    public function lock(string $driverId): void
    {
        Driver::whereKey($driverId)->lockForUpdate()->first();
    }

    /** Une activité ouverte qui gêne ce type interdit de le commencer, quelle que soit l'heure. */
    public function assertNoneOpen(string $driverId, string $type): void
    {
        $other = DriverActivity::where('driver_id', $driverId)->whereIn('activity_type', ActivityTypes::conflicting($type))->whereNull('ended_at')->orderBy('started_at')->first();
        if ($other !== null) {
            throw self::refused('type', $other->activity_type === $type
                ? '« '.ActivityTypes::label($type).' » est déjà en cours : terminez cette activité avant d’en commencer une autre.'
                : '« '.ActivityTypes::label($other->activity_type).' » est en cours : terminez cette activité avant de commencer « '.ActivityTypes::label($type).' ».');
        }
    }

    /** L'activité close qui gêne ce type et contient cet instant (heures officielles), s'il y en a une. */
    public function closedAt(string $driverId, string $type, CarbonInterface $at): ?DriverActivity
    {
        return $this->around($driverId, $type, $at)->first(static fn (DriverActivity $other): bool => ! $other->isOpen()
            && $other->officialStart()->lte($at) && $other->officialEndOrNow()->gt($at));
    }

    /** L'heure serveur elle-même tombe dans une activité close : rien ne permet de placer celle-ci. */
    public static function serverTimeTaken(DriverActivity $other): ValidationException
    {
        return self::refused('occurredAtDevice', 'Cette heure tombe pendant une activité « '.ActivityTypes::label($other->activity_type)
            .' » déjà déclarée : réessayez dans un instant, ou demandez une correction.');
    }

    /** Une période saisie au back-office : ordonnée, et pas à venir. */
    public function assertPeriod(CarbonInterface $start, ?CarbonInterface $end): void
    {
        if ($end !== null && $end->lt($start)) {
            throw self::refused('endedAt', 'La fin doit suivre le début.');
        }
        if ($start->isFuture()) {
            throw self::refused('startedAt', 'Le début ne peut pas être à venir.');
        }
        if ($end?->isFuture()) {
            throw self::refused('endedAt', 'La fin ne peut pas être à venir.');
        }
    }

    /**
     * La période d'une activité de ce type, créée ou corrigée (`$end` absent :
     * encore ouverte ; `$except` : l'activité corrigée), ne recouvre aucune autre
     * activité qui la gêne.
     */
    public function assertFree(string $driverId, string $type, CarbonInterface $start, ?CarbonInterface $end, ?string $except = null): void
    {
        foreach ($this->around($driverId, $type, $start, $except) as $other) {
            $otherEnd = $other->officialEnd();
            $overlaps = ($end === null || $other->officialStart()->lt($end)) && ($otherEnd === null || $start->lt($otherEnd));
            if ($overlaps) {
                throw self::refused('startedAt', 'Cette période recouvre une activité « '.ActivityTypes::label($other->activity_type).' » commencée le '
                    .$other->officialStart()->toIso8601String().' : corrigez d’abord l’une des deux.');
            }
        }
    }

    /**
     * Les activités qui gênent ce type et peuvent encore couvrir `$from` ou
     * la suite : ouvertes, ou terminées après lui. Une fin d'appareil retenue
     * n'excède pas la fin serveur de plus de `clock_skew_minutes`, d'où la marge.
     *
     * @return Collection<int, DriverActivity>
     */
    private function around(string $driverId, string $type, CarbonInterface $from, ?string $except = null): Collection
    {
        $margin = $from->copy()->subMinutes((int) config('mobile.driver.clock_skew_minutes'));

        return DriverActivity::where('driver_id', $driverId)->whereIn('activity_type', ActivityTypes::conflicting($type))
            ->when($except !== null, static fn ($query) => $query->whereKeyNot($except))
            ->where(static fn ($query) => $query->whereNull('ended_at')->orWhere('ended_at', '>', $margin))
            ->orderBy('started_at')->get();
    }

    private static function refused(string $field, string $message): ValidationException
    {
        return ValidationException::withMessages([$field => [$message]]);
    }
}
