<?php

declare(strict_types=1);

namespace App\Modules\Tours\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Tours\DTOs\UpdateTourStopData;
use App\Modules\Tours\Enums\TourStatus;
use App\Modules\Tours\Enums\TourStopStatus;
use App\Modules\Tours\Exceptions\TourReserved;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Models\TourStop;
use App\Shared\Support\AuditContext;
use Carbon\CarbonInterface;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

/**
 * Faire avancer un arrêt d'une tournée en cours (cycle encadré) :
 *
 * ```
 * pending ─Arrivé─► arrived ─Terminé─► completed
 * pending | arrived ─Passé (motif)─► skipped
 * ```
 *
 * Un arrêt mis « en cours » par l'interne se termine ou se passe comme un
 * arrêt atteint. Rien ne bouge pendant qu'un planificateur réserve la tournée.
 * L'ordre de passage n'est pas imposé : sur le terrain, deux arrêts voisins
 * s'inversent. Rejouer une transition faite ne réécrit rien.
 *
 * L'appelant fournit la tournée de son périmètre, **verrouillée**, et l'heure
 * de l'événement (serveur au portail, appareil pour l'application).
 */
final readonly class AdvanceTourStop
{
    public const array ARRIVE_FROM = [TourStopStatus::PENDING];

    public const array COMPLETE_FROM = [TourStopStatus::ARRIVED, TourStopStatus::IN_PROGRESS];

    public const array SKIP_FROM = [TourStopStatus::PENDING, TourStopStatus::ARRIVED, TourStopStatus::IN_PROGRESS];

    public const string RESERVED = 'Cette tournée est en cours de planification : réessayez plus tard.';

    public function __construct(private UpdateTourStopAction $update, private WriteAuditLog $audit) {}

    public function arrive(Tour $tour, string $stopId, CarbonInterface $at, AuditContext $context): TourStop
    {
        return $this->move($tour, $stopId, self::ARRIVE_FROM, TourStopStatus::ARRIVED, ['actualArrivalAt' => $at], $context);
    }

    public function complete(Tour $tour, string $stopId, CarbonInterface $at, AuditContext $context): TourStop
    {
        return $this->move($tour, $stopId, self::COMPLETE_FROM, TourStopStatus::COMPLETED, ['actualDepartureAt' => $at], $context);
    }

    public function skip(Tour $tour, string $stopId, string $reason, AuditContext $context): TourStop
    {
        return DB::transaction(function () use ($tour, $stopId, $reason, $context): TourStop {
            $stop = $this->move($tour, $stopId, self::SKIP_FROM, TourStopStatus::SKIPPED, [], $context, $skipped);
            if ($skipped) {
                $this->audit->execute($context->organizationId, $context->user, 'tour_stop.skipped', $stop, null, ['reason' => $reason], null, $context->ipAddress);
            }

            return $stop;
        });
    }

    /**
     * @param  list<TourStopStatus>  $from
     * @param  array<string, mixed>  $times
     */
    private function move(Tour $tour, string $stopId, array $from, TourStopStatus $to, array $times, AuditContext $context, ?bool &$changed = null): TourStop
    {
        return DB::transaction(function () use ($tour, $stopId, $from, $to, $times, $context, &$changed): TourStop {
            $stop = $tour->stops()->whereKey($stopId)->lockForUpdate()->first()
                ?? throw new NotFoundHttpException('Arrêt introuvable.');
            $changed = false;

            if ($stop->status === $to) {
                return $stop;
            }
            if ($tour->status !== TourStatus::IN_PROGRESS) {
                $this->fail('Démarrez la tournée avant de faire avancer ses arrêts.');
            }
            if ($tour->locked_by !== null) {
                throw TourReserved::withMessages(['status' => [self::RESERVED]]);
            }
            if (! in_array($stop->status, $from, true)) {
                $this->fail(sprintf('Un arrêt « %s » ne peut pas passer à « %s ».', $stop->status->label(), $to->label()));
            }

            $changed = true;

            return $this->update->execute($stop, UpdateTourStopData::fromValidated(['status' => $to->value, ...$times]), $context);
        });
    }

    private function fail(string $message): never
    {
        throw ValidationException::withMessages(['status' => [$message]]);
    }
}
