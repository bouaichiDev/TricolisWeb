<?php

declare(strict_types=1);

namespace App\Modules\Tours\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Orders\Models\OrderService;
use App\Modules\Statuses\Services\StatusMachine;
use App\Shared\Database\MorphMap;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Clore un service à l'arrêt (effectué, échec, client absent…) : l'issue est
 * un statut du référentiel parmi ceux offerts au chauffeur, et la transition
 * depuis le statut actuel doit exister dans `status_transitions` — le cycle de
 * vie d'un service n'est pas décidé par le code. Un statut qui exige un motif
 * exige un motif. Le même statut ne réécrit rien. Le changement publie l'étape
 * de suivi (`TracksStatusChanges`) ; audit `order_service.closed`.
 */
final readonly class CloseOrderService
{
    public function __construct(private StatusMachine $machine, private WriteAuditLog $audit) {}

    /**
     * @param  list<string>  $outcomes
     * @param  list<string>  $final  issues posées : plus de modification directe ici
     */
    public function execute(OrderService $service, string $outcome, ?string $reason, array $outcomes, AuditContext $context, array $final = []): OrderService
    {
        return DB::transaction(function () use ($service, $outcome, $reason, $outcomes, $context, $final): OrderService {
            $locked = OrderService::whereKey($service->getKey())->lockForUpdate()->firstOrFail();
            $current = $locked->status?->value;

            if ($current === $outcome) {
                return $locked;
            }
            if (in_array($current, $final, true)) {
                throw ValidationException::withMessages(['status' => ['L’issue de ce service est déjà posée : elle ne se modifie plus depuis l’application.']]);
            }
            // Un statut désactivé depuis le téléchargement ne se pose plus, même si sa transition demeure.
            if (! in_array($outcome, $outcomes, true) || $this->machine->status(MorphMap::ORDER_SERVICE, $outcome)?->active !== true
                || ! $this->machine->allows(MorphMap::ORDER_SERVICE, $current, $outcome)) {
                throw ValidationException::withMessages(['status' => ['Cette issue n’est pas permise depuis l’état du service : la transition n’est pas déclarée au référentiel.']]);
            }
            if ($this->machine->requiresReason(MorphMap::ORDER_SERVICE, $outcome) && trim((string) $reason) === '') {
                throw ValidationException::withMessages(['reason' => ['Précisez le motif de cette issue.']]);
            }

            $locked->forceFill(['status' => $outcome])->save();
            $this->audit->execute($context->organizationId, $context->user, 'order_service.closed', $locked,
                ['status' => $current], ['status' => $outcome, 'reason' => $reason], null, $context->ipAddress);

            return $locked;
        });
    }
}
