<?php

declare(strict_types=1);

namespace App\Modules\Tours\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Orders\Models\OrderService;
use App\Modules\Statuses\Services\StatusMachine;
use App\Modules\Tours\Models\ServiceExecution;
use App\Modules\Tours\Models\TourStop;
use App\Shared\Database\MorphMap;
use App\Shared\Support\AuditContext;
use Carbon\CarbonInterface;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Démarrer et terminer une prestation à un arrêt (`service_executions`).
 *
 * Démarrer une seconde fois, ou terminer une seconde fois, ne réécrit rien.
 * Au démarrage, le service passe au statut configuré (« en cours ») si la
 * transition existe au référentiel et que son issue n'est pas déjà posée ;
 * sinon le début est enregistré sans toucher au statut. Le statut du service
 * ne dépend jamais de la livraison des colis. Audits `service_execution.*`.
 */
final readonly class ExecuteService
{
    public function __construct(private StatusMachine $machine, private WriteAuditLog $audit) {}

    /**
     * @param  list<string>  $final
     */
    public function start(OrderService $service, TourStop $stop, ?CarbonInterface $deviceAt, string $started, array $final, AuditContext $context): ServiceExecution
    {
        return DB::transaction(function () use ($service, $stop, $deviceAt, $started, $final, $context): ServiceExecution {
            $locked = OrderService::whereKey($service->getKey())->lockForUpdate()->firstOrFail();
            $existing = ServiceExecution::where('order_service_id', $locked->id)->where('tour_stop_id', $stop->id)->first();
            if ($existing !== null) {
                return $existing;
            }
            if (in_array($locked->status?->value, $final, true)) {
                throw ValidationException::withMessages(['orderServiceId' => ['L’issue de ce service est déjà posée : la prestation ne se démarre plus.']]);
            }

            $execution = ServiceExecution::create([
                'order_service_id' => $locked->id, 'tour_stop_id' => $stop->id, 'user_id' => $context->user?->id,
                'started_at_device' => $deviceAt, 'started_at' => now(),
            ]);
            $current = $locked->status?->value;
            if (! in_array($current, $final, true) && $current !== $started && $this->machine->allows(MorphMap::ORDER_SERVICE, $current, $started)) {
                $locked->forceFill(['status' => $started])->save();
            }
            $this->audit->execute($context->organizationId, $context->user, 'service_execution.started', $execution, null,
                ['orderServiceId' => $locked->id, 'stopId' => $stop->id, 'deviceAt' => $deviceAt?->toIso8601String()], null, $context->ipAddress);

            return $execution;
        });
    }

    /**
     * @param  array{quantityDone?: float|int|null, quantityNotDone?: float|int|null, reason?: string|null}  $data
     */
    public function end(OrderService $service, TourStop $stop, ?CarbonInterface $deviceAt, array $data, AuditContext $context): ServiceExecution
    {
        return DB::transaction(function () use ($service, $stop, $deviceAt, $data, $context): ServiceExecution {
            $execution = ServiceExecution::where('order_service_id', $service->id)->where('tour_stop_id', $stop->id)->lockForUpdate()->first()
                ?? throw ValidationException::withMessages(['orderServiceId' => ['Démarrez la prestation avant de la terminer.']]);
            if ($execution->ended_at !== null) {
                return $execution;
            }

            $execution->forceFill([
                'ended_at_device' => $deviceAt, 'ended_at' => now(), 'quantity_done' => $data['quantityDone'] ?? null,
                'quantity_not_done' => $data['quantityNotDone'] ?? null, 'reason' => $data['reason'] ?? null, 'version' => $execution->version + 1,
            ])->save();
            $this->audit->execute($context->organizationId, $context->user, 'service_execution.ended', $execution, null,
                ['durationMinutes' => $execution->durationMinutes(), 'quantityDone' => $data['quantityDone'] ?? null, 'reason' => $data['reason'] ?? null], null, $context->ipAddress);

            return $execution;
        });
    }
}
