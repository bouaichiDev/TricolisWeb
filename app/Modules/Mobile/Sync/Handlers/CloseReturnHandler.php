<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync\Handlers;

use App\Modules\Mobile\Services\CurrentMobileContext;
use App\Modules\Mobile\Sync\DepotReturns;
use App\Modules\Mobile\Sync\OperationHandler;
use App\Modules\Mobile\Sync\OperationResult;
use App\Modules\Mobile\Sync\ReturnCodes;
use App\Modules\Mobile\Sync\TourLines;
use App\Modules\Tours\Actions\ReconcileTourReturn;
use Illuminate\Support\Facades\Validator;

/**
 * `depot.return.close` : le dépôt clôt le retour d'une tournée, avec un motif
 * si des colis attendus n'ont pas été retrouvés, quand les règles le permettent
 * (`TourDeparture::isClosable`). Droit `tours.receive_returns`, tournée d'un
 * dépôt servi. La réponse est le retour, clos ; un second envoi le rend inchangé.
 */
final readonly class CloseReturnHandler implements OperationHandler
{
    public function __construct(private TourLines $lines, private DepotReturns $returns, private ReconcileTourReturn $reconcile) {}

    public function type(): string
    {
        return 'depot.return.close';
    }

    public function apply(array $operation, CurrentMobileContext $context): OperationResult
    {
        $data = Validator::make((array) ($operation['payload'] ?? []), [
            'tourId' => ['required', 'string', 'ulid'],
            'reason' => ['nullable', 'string', 'max:2000'],
        ])->validate();

        $tour = $this->lines->returnTour($context, $data['tourId'], ConfirmReturnHandler::PERMISSION);
        $return = $this->reconcile->execute($tour, $data['reason'] ?? null, ReturnCodes::all(), $context->auditContext());

        return OperationResult::accepted($this->returns->row($tour), $return->version);
    }
}
