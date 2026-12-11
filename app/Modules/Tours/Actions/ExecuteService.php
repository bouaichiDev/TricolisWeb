<?php

declare(strict_types=1);

namespace App\Modules\Tours\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Orders\Models\OrderService;
use App\Modules\Statuses\Services\StatusMachine;
use App\Modules\Tours\Models\ServiceExecution;
use App\Modules\Tours\Models\ServiceExecutionItem;
use App\Modules\Tours\Models\TourStop;
use App\Modules\Tours\Services\ServiceArticles;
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
     * Terminer, avec le compte rendu article par article : chaque article doit
     * être un de ceux de la prestation (sinon « article étranger »), les
     * quantités ne dépassent pas la quantité allouée, et une quantité non
     * réalisée, manquante ou abîmée exige un motif.
     *
     * @param  array{quantityDone?: float|int|null, quantityNotDone?: float|int|null, reason?: string|null, items?: list<array<string, mixed>>}  $data
     */
    public function end(OrderService $service, TourStop $stop, ?CarbonInterface $deviceAt, array $data, AuditContext $context): ServiceExecution
    {
        return DB::transaction(function () use ($service, $stop, $deviceAt, $data, $context): ServiceExecution {
            $execution = ServiceExecution::where('order_service_id', $service->id)->where('tour_stop_id', $stop->id)->lockForUpdate()->first()
                ?? throw ValidationException::withMessages(['orderServiceId' => ['Démarrez la prestation avant de la terminer.']]);
            if ($execution->ended_at !== null) {
                return $execution;
            }
            $items = $this->items($service, $data['items'] ?? []);

            $execution->forceFill([
                'ended_at_device' => $deviceAt, 'ended_at' => now(), 'quantity_done' => $data['quantityDone'] ?? null,
                'quantity_not_done' => $data['quantityNotDone'] ?? null, 'reason' => $data['reason'] ?? null, 'version' => $execution->version + 1,
            ])->save();
            foreach ($items as $item) {
                ServiceExecutionItem::updateOrCreate(['service_execution_id' => $execution->id, 'order_line_id' => $item['order_line_id']], $item);
            }
            $this->audit->execute($context->organizationId, $context->user, 'service_execution.ended', $execution, null,
                ['durationMinutes' => $execution->durationMinutes(), 'quantityDone' => $data['quantityDone'] ?? null, 'reason' => $data['reason'] ?? null], null, $context->ipAddress);

            return $execution;
        });
    }

    /**
     * @param  list<array<string, mixed>>  $items
     * @return list<array<string, mixed>>
     */
    private function items(OrderService $service, array $items): array
    {
        $articles = collect(ServiceArticles::of([$service->id])->get($service->id, []))->keyBy('orderLineId');
        $lines = array_map(static fn (array $item): string => (string) ($item['orderLineId'] ?? ''), $items);
        if (count($lines) !== count(array_unique($lines))) {
            throw ValidationException::withMessages(['items' => ['Un article ne se déclare qu’une fois par compte rendu.']]);
        }
        // Au millième, comme les colonnes `decimal(12,3)` : 0,1 + 0,2 ne dépasse pas 0,3.
        $milli = static fn (float $value): int => (int) round($value * 1000);

        return array_map(static function (array $item) use ($articles, $milli): array {
            $article = $articles->get((string) ($item['orderLineId'] ?? ''))
                ?? throw ValidationException::withMessages(['items' => ['Cet article ne fait pas partie de la prestation.']]);
            [$done, $notDone, $missing, $damaged] = array_map(static fn (string $key): float => round((float) ($item[$key] ?? 0), 3), ['done', 'notDone', 'missing', 'damaged']);
            if ($milli($done + $notDone + $missing + $damaged) > $milli((float) $article['quantity'])) {
                throw ValidationException::withMessages(['items' => ["Les quantités dépassent celles de « {$article['name']} »."]]);
            }
            // Tout ce qui n'est pas réalisé, déclaré ou non, se justifie.
            if ($milli($done) < $milli((float) $article['quantity']) && trim((string) ($item['reason'] ?? '')) === '') {
                throw ValidationException::withMessages(['items' => ["Précisez le motif pour « {$article['name']} » : tout n’est pas réalisé."]]);
            }

            return ['order_line_id' => $article['orderLineId'], 'quantity_done' => $done, 'quantity_not_done' => $notDone,
                'quantity_missing' => $missing, 'quantity_damaged' => $damaged, 'reason' => $item['reason'] ?? null];
        }, $items);
    }
}
