<?php

declare(strict_types=1);

namespace App\Modules\Drivers\Models;

use App\Modules\Organizations\Models\Organization;
use App\Modules\Tours\Models\Tour;
use App\Shared\Database\Concerns\HasUlid;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Une activité déclarée par le chauffeur (service, pause, attente —
 * `mobile.driver.activities`), éventuellement hors ligne.
 *
 * Ses heures officielles : celles de l'appareil (le terrain, même envoyé des
 * heures plus tard) quand elles sont plausibles, corrigées de l'écart de son
 * horloge s'il est connu (`clock_offset_seconds`) ; sinon celles de la réception
 * serveur ; après une correction du back-office, les heures corrigées
 * (écrites sur les colonnes serveur) font toujours foi. Rattachée au module
 * Drivers : elle appartient au chauffeur, la tournée n'est qu'un contexte
 * facultatif.
 */
#[Fillable([
    'organization_id', 'driver_id', 'tour_id', 'activity_type', 'client_reference', 'started_at_device', 'started_at',
    'ended_at_device', 'ended_at', 'clock_offset_seconds', 'device_time_discarded', 'source', 'corrected_by', 'corrected_at', 'correction_reason', 'version',
])]
class DriverActivity extends Model
{
    use HasUlid;

    /** Déclarée par l'application. */
    public const string SOURCE_DEVICE = 'device';

    /** Corrigée au back-office : ses heures font foi. */
    public const string SOURCE_BACKOFFICE = 'backoffice';

    /** Heures officielles prises sur la réception serveur (horloge de l'appareil écartée). */
    public const string TIME_SERVER = 'server';

    /** Heures de l'appareil corrigées de l'écart connu de son horloge. */
    public const string TIME_DEVICE_CORRECTED = 'device_corrected';

    protected $table = 'driver_activities';

    protected $keyType = 'string';

    public $incrementing = false;

    /** @var array<string, mixed> */
    protected $attributes = ['source' => self::SOURCE_DEVICE, 'version' => 1, 'device_time_discarded' => false];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'started_at_device' => 'datetime', 'started_at' => 'datetime', 'ended_at_device' => 'datetime', 'ended_at' => 'datetime',
            'corrected_at' => 'datetime', 'version' => 'integer', 'clock_offset_seconds' => 'integer', 'device_time_discarded' => 'boolean',
        ];
    }

    /**
     * D'où viennent les heures officielles : `backoffice` après une
     * correction ; `device` quand les heures de l'appareil sont présentes,
     * ordonnées, pas en avance de plus de `mobile.driver.clock_skew_minutes`
     * sur la réception serveur, pas plus anciennes que
     * `mobile.driver.max_offline_days` et d'une durée d'au plus
     * `mobile.driver.max_activity_minutes` ; `device_corrected` si ces mêmes
     * règles tiennent sur les heures corrigées de l'écart connu ; sinon `server`.
     */
    public function timeSource(): string
    {
        if ($this->source === self::SOURCE_BACKOFFICE) {
            return self::SOURCE_BACKOFFICE;
        }

        if (! $this->deviceTrusted()) {
            return self::TIME_SERVER;
        }

        return $this->clock_offset_seconds === null ? self::SOURCE_DEVICE : self::TIME_DEVICE_CORRECTED;
    }

    public function officialStart(): CarbonInterface
    {
        return $this->usesDeviceTime() ? $this->corrected($this->started_at_device) : $this->started_at;
    }

    /** Fin officielle ; `null` tant que l'activité est ouverte. */
    public function officialEnd(): ?CarbonInterface
    {
        return $this->usesDeviceTime() ? $this->corrected($this->ended_at_device) : $this->ended_at;
    }

    /** Durée officielle en minutes, une fois terminée. */
    public function durationMinutes(): ?int
    {
        $end = $this->officialEnd();

        return $end === null ? null : (int) round($this->officialStart()->diffInSeconds($end) / 60);
    }

    /** Fin officielle, ou l'instant présent pour une activité encore ouverte (résumés, chevauchements). */
    public function officialEndOrNow(): CarbonInterface
    {
        return $this->officialEnd() ?? now();
    }

    public function isOpen(): bool
    {
        return $this->ended_at === null;
    }

    /**
     * L'écart à retenir pour une activité : au-delà de la tolérance, sinon
     * l'horloge est jugée juste (et un écart inconnu reste inconnu).
     */
    public static function significantOffset(?int $offset): ?int
    {
        return $offset !== null && abs($offset) > (int) config('mobile.driver.clock_skew_minutes') * 60 ? $offset : null;
    }

    private function usesDeviceTime(): bool
    {
        return in_array($this->timeSource(), [self::SOURCE_DEVICE, self::TIME_DEVICE_CORRECTED], true);
    }

    private function corrected(?CarbonInterface $at): ?CarbonInterface
    {
        return $at?->copy()->addSeconds((int) $this->clock_offset_seconds);
    }

    private function deviceTrusted(): bool
    {
        [$from, $to] = [$this->corrected($this->started_at_device), $this->corrected($this->ended_at_device)];
        if ($this->device_time_discarded || $from === null || ! self::plausible($from, $this->started_at)) {
            return false;
        }
        if ($this->ended_at === null) {
            return true;
        }

        return $to !== null && $to->gte($from) && self::plausible($to, $this->ended_at)
            && $from->diffInMinutes($to) <= (int) config('mobile.driver.max_activity_minutes');
    }

    /** Une heure ni en avance sur sa réception, ni plus ancienne que ce qu'un appareil reste hors ligne. */
    private static function plausible(CarbonInterface $at, CarbonInterface $received): bool
    {
        return ! $at->gt($received->copy()->addMinutes((int) config('mobile.driver.clock_skew_minutes')))
            && ! $at->lt($received->copy()->subDays((int) config('mobile.driver.max_offline_days')));
    }

    /** Le fuseau de son organisation : celui des jours de travail et des anomalies. */
    public function organizationTimezone(): string
    {
        return (string) ($this->organization?->timezone ?? config('app.timezone'));
    }

    /**
     * @return BelongsTo<Organization, $this>
     */
    public function organization(): BelongsTo
    {
        return $this->belongsTo(Organization::class, 'organization_id');
    }

    /**
     * @return BelongsTo<Driver, $this>
     */
    public function driver(): BelongsTo
    {
        return $this->belongsTo(Driver::class, 'driver_id');
    }

    /**
     * @return BelongsTo<Tour, $this>
     */
    public function tour(): BelongsTo
    {
        return $this->belongsTo(Tour::class, 'tour_id');
    }
}
