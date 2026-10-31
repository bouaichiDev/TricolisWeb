<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync\Handlers;

use App\Modules\Mobile\Services\CurrentMobileContext;
use App\Modules\Mobile\Sync\DepotReceptions;
use App\Modules\Mobile\Sync\OperationHandler;
use App\Modules\Mobile\Sync\OperationResult;
use App\Modules\Mobile\Sync\ReceptionRows;
use App\Modules\Receptions\Actions\CloseReception;
use Illuminate\Support\Facades\Validator;

/**
 * `reception.close` : clôture décidée sur l'appareil (`receptions.close`).
 * Partielle seulement si elle est demandée. La décision porte sur la
 * version de la réception que l'agent a vue : elle ne change qu'aux
 * transitions de statut (premier constat, clôture, réouverture), qui font
 * conflit. Un constat d'un autre agent ou un colis ajouté par un ré-import
 * ne la changent pas : le serveur revérifie alors les colis non constatés
 * (clôture complète refusée s'il en reste).
 */
final readonly class CloseReceptionHandler implements OperationHandler
{
    public function __construct(private DepotReceptions $receptions, private CloseReception $close) {}

    public function type(): string
    {
        return 'reception.close';
    }

    public function apply(array $operation, CurrentMobileContext $context): OperationResult
    {
        $payload = (array) ($operation['payload'] ?? []);
        $reception = $this->receptions->locked($context, $payload['receptionId'] ?? null, 'receptions.close');
        $data = Validator::make($payload, ['partial' => ['required', 'boolean']])->validate();
        $seen = $operation['entityVersion'] ?? null;

        if ($seen !== null && (int) $seen !== $reception->version) {
            return OperationResult::conflict(ReceptionRows::reception($reception->load('customer')), 'Cette réception a changé depuis votre décision.');
        }

        $closed = $this->close->execute($reception, (bool) $data['partial'], $context->auditContext());

        return OperationResult::accepted(ReceptionRows::reception($closed->load('customer')), $closed->version);
    }
}
