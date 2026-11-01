<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync\Handlers;

use App\Modules\Mobile\Services\CurrentMobileContext;
use App\Modules\Mobile\Sync\ApplyOperations;
use App\Modules\Mobile\Sync\DriverTours;
use App\Modules\Mobile\Sync\OperationHandler;
use App\Modules\Mobile\Sync\OperationResult;
use App\Modules\Mobile\Sync\TourLines;
use App\Modules\Tours\Actions\SubmitTourReturn;
use Illuminate\Support\Facades\Validator;

/**
 * `tour.return.submit` : le chauffeur déclare la fin du déchargement, à
 * l'heure de l'appareil (plausible), avec un motif s'il reste des colis dans
 * son camion. Sa tournée (chauffeur affecté, relu, quels que soient son statut
 * et sa date), une fois partie (`SubmitTourReturn`). La réponse est la tournée
 * telle que l'appareil la voit, avec son retour ; un second envoi la rend
 * inchangée.
 */
final readonly class SubmitReturnHandler implements OperationHandler
{
    public function __construct(private TourLines $lines, private DriverTours $tours, private SubmitTourReturn $submit) {}

    public function type(): string
    {
        return 'tour.return.submit';
    }

    public function apply(array $operation, CurrentMobileContext $context): OperationResult
    {
        $data = Validator::make((array) ($operation['payload'] ?? []), [
            'tourId' => ['required', 'string', 'ulid'],
            'reason' => ['nullable', 'string', 'max:2000'],
        ])->validate();

        $tour = $this->lines->driverReturnTour($context, $data['tourId']);
        $return = $this->submit->execute($tour, $data['reason'] ?? null, ApplyOperations::deviceTime($operation['occurredAtDevice'] ?? null),
            array_values((array) config('mobile.returns.returnable')), $context->auditContext());

        return OperationResult::accepted($this->tours->row($tour->setRelation('tourReturn', $return)->load(['driver:id,name', 'vehicle:id,registration_number']), (string) $tour->driver_id), $return->version);
    }
}
