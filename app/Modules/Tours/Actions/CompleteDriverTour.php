<?php

declare(strict_types=1);

namespace App\Modules\Tours\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Statuses\Services\StatusMachine;
use App\Modules\Tours\DTOs\UpdateTourData;
use App\Modules\Tours\Exceptions\TourReserved;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Models\TourReturn;
use App\Modules\Tours\Models\TourStop;
use App\Modules\Tours\Services\TourCompletionAnomalies;
use App\Shared\Database\MorphMap;
use App\Shared\Support\AuditContext;
use Carbon\CarbonInterface;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

/**
 * Le chauffeur termine sa tournée (`UpdateTourAction`, audit `tour.status_changed`,
 * puis `tour.completed_by_driver`), relue sous verrou, jugée à l'application :
 *
 * - elle n'est plus à ce chauffeur : introuvable ; déjà terminée : rien ne s'écrit ;
 * - la transition vient du référentiel, la cible de la configuration ;
 * - réservée par un planificateur : refus temporaire, l'appareil réessaiera ;
 * - un arrêt ni terminé ni passé bloque : passer un arrêt est un geste du chauffeur ;
 * - une anomalie (`TourCompletionAnomalies`) se clôture si la configuration le
 *   permet, avec un motif si elle l'exige, et si le chauffeur l'a vue : un type absent
 *   de `$acknowledged` (récapitulatif de l'appareil) est refusé, il doit le lire et
 *   recommencer. Sans liste, le motif suffit.
 *
 * Clôturer ne réconcilie pas le retour et ne touche à aucun statut de colis. Une
 * tournée terminée sans retour rend ses colis au stock (`DepotStockAway`) : s'il en
 * reste dans le camion, le retour commence ici, ils restent hors du stock jusqu'à
 * leur confirmation par le dépôt.
 */
final readonly class CompleteDriverTour
{
    public function __construct(private UpdateTourAction $update, private WriteAuditLog $audit, private StatusMachine $machine) {}

    /**
     * @param  list<string>|null  $acknowledged  les types d'anomalies montrés au chauffeur
     */
    public function execute(Tour $tour, ?string $reason, ?array $acknowledged, CarbonInterface $endedAt, AuditContext $context): Tour
    {
        return DB::transaction(function () use ($tour, $reason, $acknowledged, $endedAt, $context): Tour {
            $locked = Tour::whereKey($tour->getKey())->lockForUpdate()->firstOrFail();
            $target = (string) config('mobile.driver.complete_status');

            if ($locked->driver_id !== $tour->driver_id) {
                throw new NotFoundHttpException('Tournée introuvable.');
            }
            if ($locked->status->value === $target) {
                return $locked;
            }
            // Le cycle de vie des tournées est celui du référentiel (`status_transitions`), pas une liste du code.
            if (! $this->machine->allows(MorphMap::TOUR, $locked->status->value, $target)) {
                $this->fail('status', 'Cette tournée ne peut pas être clôturée dans son état actuel.');
            }
            if ($locked->locked_by !== null) {
                throw TourReserved::withMessages(['status' => [AdvanceTourStop::RESERVED]]);
            }
            $this->refuseOpenStops($locked);

            $reason = trim((string) $reason) === '' ? null : trim((string) $reason);
            $anomalies = TourCompletionAnomalies::of($locked);
            $this->refuseAnomalies($anomalies, $reason, $acknowledged);

            // Une fin avant le départ n'a pas eu lieu : l'horloge de l'appareil se trompe.
            $end = $locked->actual_start_at !== null && $endedAt->lt($locked->actual_start_at) ? now() : $endedAt;
            $closed = $this->update->execute($locked, UpdateTourData::fromValidated(['status' => $target, 'actualEndAt' => $end->copy()->utc()]), $context);
            $started = isset($anomalies['on_truck']) || isset($anomalies['refused'])
                ? TourReturn::firstOrCreate(['tour_id' => $closed->id], ['organization_id' => $closed->organization_id, 'depot_id' => $closed->depot_id])->wasRecentlyCreated : false;

            $this->audit->execute($context->organizationId, $context->user, 'tour.completed_by_driver', $closed, null,
                ['reason' => $reason, 'anomalies' => $anomalies, 'acknowledged' => $acknowledged, 'returnStarted' => $started], null, $context->ipAddress);

            return $closed;
        });
    }

    private function refuseOpenStops(Tour $tour): void
    {
        $open = AdvanceTourStop::openStops($tour)->with('address:id,name')->orderBy('sequence')->lockForUpdate()->get();
        if ($open->isEmpty()) {
            return;
        }
        $names = $open->map(static fn (TourStop $stop): string => trim('arrêt '.$stop->sequence.' '.$stop->address?->name))->implode(', ');

        $this->fail('stops', "Des arrêts ne sont ni terminés ni passés ({$names}) : terminez-les ou passez-les d’abord.");
    }

    /**
     * @param  array<string, list<string>>  $anomalies
     * @param  list<string>|null  $acknowledged
     */
    private function refuseAnomalies(array $anomalies, ?string $reason, ?array $acknowledged): void
    {
        if ($anomalies === []) {
            return;
        }
        if (! config('mobile.driver.completion.allow_with_anomalies')) {
            $this->fail('anomalies', 'Cette tournée ne se clôture pas avec des anomalies : '.TourCompletionAnomalies::describe($anomalies).'.');
        }
        $unseen = $acknowledged === null ? [] : array_diff_key($anomalies, array_flip($acknowledged));
        if ($unseen !== []) {
            $this->fail('anomalies', 'Le serveur constate des anomalies absentes de votre récapitulatif : '.TourCompletionAnomalies::describe($unseen).'. Vérifiez puis recommencez.');
        }
        if (config('mobile.driver.completion.require_reason') && $reason === null) {
            $this->fail('reason', 'Précisez le motif de la clôture : '.TourCompletionAnomalies::describe($anomalies).'.');
        }
    }

    private function fail(string $field, string $message): never
    {
        throw ValidationException::withMessages([$field => [$message]]);
    }
}
