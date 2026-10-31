<?php

declare(strict_types=1);

namespace App\Modules\Tours\Models;

use App\Modules\Orders\Models\OrderService;
use App\Shared\Database\Concerns\HasUlid;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * L'exécution d'une prestation à un arrêt : début, fin, quantités, motif.
 *
 * La durée réelle se lit sur les heures de l'appareil quand elles sont
 * plausibles (le terrain, même hors ligne : l'envoi peut venir bien après),
 * sinon sur celles du serveur.
 */
#[Fillable([
    'order_service_id', 'tour_stop_id', 'user_id', 'started_at_device', 'started_at', 'ended_at_device', 'ended_at',
    'quantity_done', 'quantity_not_done', 'reason', 'version',
])]
class ServiceExecution extends Model
{
    use HasUlid;

    protected $table = 'service_executions';

    protected $keyType = 'string';

    public $incrementing = false;

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'started_at_device' => 'datetime', 'started_at' => 'datetime', 'ended_at_device' => 'datetime', 'ended_at' => 'datetime',
            'quantity_done' => 'decimal:3', 'quantity_not_done' => 'decimal:3', 'version' => 'integer',
        ];
    }

    /**
     * D'où vient la durée officielle : `device` quand les heures de l'appareil
     * sont ordonnées, pas en avance sur la réception serveur (horloge tolérée
     * `mobile.driver.clock_skew_minutes`) et d'une longueur plausible
     * (`mobile.driver.max_service_minutes`) ; sinon `server`.
     */
    public function durationSource(): ?string
    {
        if ($this->ended_at === null) {
            return null;
        }
        [$from, $to] = [$this->started_at_device, $this->ended_at_device];
        if ($from === null || $to === null || $to->lt($from)) {
            return 'server';
        }
        $ahead = $to->gt($this->ended_at->copy()->addMinutes((int) config('mobile.driver.clock_skew_minutes')));

        return $ahead || $from->diffInMinutes($to) > (int) config('mobile.driver.max_service_minutes') ? 'server' : 'device';
    }

    /** Durée réelle en minutes, une fois terminée. */
    public function durationMinutes(): ?int
    {
        if ($this->ended_at === null) {
            return null;
        }
        [$from, $to] = $this->durationSource() === 'device' ? [$this->started_at_device, $this->ended_at_device] : [$this->started_at, $this->ended_at];

        return (int) round($from->diffInSeconds($to) / 60);
    }

    /**
     * @return HasMany<ServiceExecutionItem, $this>
     */
    public function items(): HasMany
    {
        return $this->hasMany(ServiceExecutionItem::class, 'service_execution_id');
    }

    /**
     * @return BelongsTo<OrderService, $this>
     */
    public function orderService(): BelongsTo
    {
        return $this->belongsTo(OrderService::class, 'order_service_id');
    }
}
