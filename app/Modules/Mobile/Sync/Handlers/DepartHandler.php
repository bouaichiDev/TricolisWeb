<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync\Handlers;

use App\Modules\Mobile\Services\CurrentMobileContext;
use App\Modules\Mobile\Sync\ApplyOperations;
use App\Modules\Mobile\Sync\OperationHandler;
use App\Modules\Mobile\Sync\OperationResult;
use App\Modules\Mobile\Sync\TourLines;
use App\Modules\Mobile\Sync\TourRows;
use App\Modules\Tours\Actions\DepartTour;
use Illuminate\Support\Facades\Validator;

/**
 * `tour.depart` : le chauffeur valide son chargement et part, à l'heure de
 * l'appareil (pas celle de l'envoi, qui peut venir bien après). Départ
 * partiel déclaré avec motif s'il reste des colis non chargés.
 */
final readonly class DepartHandler implements OperationHandler
{
    public function __construct(private TourLines $lines, private DepartTour $depart) {}

    public function type(): string
    {
        return 'tour.depart';
    }

    public function apply(array $operation, CurrentMobileContext $context): OperationResult
    {
        $data = Validator::make((array) ($operation['payload'] ?? []), [
            'tourId' => ['required', 'string', 'ulid'],
            'partial' => ['required', 'boolean'],
            'reason' => ['nullable', 'string', 'max:500'],
        ])->validate();

        $tour = $this->lines->driverTour($context, $data['tourId']);
        // Une horloge invraisemblable (année fausse, avance) cède la place à celle du serveur.
        $departedAt = (ApplyOperations::deviceTime($operation['occurredAtDevice'] ?? null) ?? now())->utc();
        $started = $this->depart->execute($tour, (string) config('mobile.driver.loading.loaded'), (bool) $data['partial'], $data['reason'] ?? null, $departedAt, $context->auditContext(),
            (string) config('mobile.driver.depart_status'));

        return OperationResult::accepted(TourRows::tour($started->load(['driver:id,name', 'vehicle:id,registration_number'])));
    }
}
