<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync\Handlers;

use App\Modules\Mobile\Services\CurrentMobileContext;
use App\Modules\Mobile\Sync\OperationHandler;
use App\Modules\Mobile\Sync\OperationResult;
use App\Modules\Mobile\Sync\TourLines;
use App\Modules\Mobile\Sync\TourRows;
use App\Modules\Tours\Actions\FinishTourPreparation;
use Illuminate\Support\Facades\Validator;

/**
 * `tour.preparation.finish` : l'agent termine la préparation d'une tournée de son dépôt, au quai
 * choisi (facultatif). Droit `tours.prepare`, tournée encore à préparer ; le statut de la tournée
 * ne change pas. La réponse est la tournée telle que l'appareil la voit.
 */
final readonly class FinishPreparationHandler implements OperationHandler
{
    public function __construct(private TourLines $lines, private FinishTourPreparation $finish) {}

    public function type(): string
    {
        return 'tour.preparation.finish';
    }

    public function apply(array $operation, CurrentMobileContext $context): OperationResult
    {
        $data = Validator::make((array) ($operation['payload'] ?? []), [
            'tourId' => ['required', 'string', 'ulid'],
            'dockId' => ['present', 'nullable', 'string', 'ulid'],
        ])->validate();

        $tour = $this->lines->tour($context, $data['tourId'], PrepareHandler::PERMISSION);
        $this->finish->execute($tour, $data['dockId'], $context->auditContext());

        return OperationResult::accepted(TourRows::tour($tour->load(['driver:id,name', 'vehicle:id,registration_number', 'preparation.dock'])));
    }
}
