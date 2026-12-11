<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync\Handlers;

use App\Modules\Drivers\Actions\EndDriverActivity;
use App\Modules\Drivers\Actions\StartDriverActivity;
use App\Modules\Drivers\Models\Driver;
use App\Modules\Drivers\Support\ActivityTypes;
use App\Modules\Mobile\Services\CurrentMobileContext;
use App\Modules\Mobile\Sync\ApplyOperations;
use App\Modules\Mobile\Sync\DriverActivities;
use App\Modules\Mobile\Sync\OperationHandler;
use App\Modules\Mobile\Sync\OperationResult;
use App\Modules\Mobile\Sync\TourLines;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;

/**
 * `driver.activity.start` : le chauffeur commence un service, une pause, une
 * attente (`mobile.driver.activities`), à l'heure de son appareil, corrigée de
 * l'écart de son horloge s'il est connu (`clockOffsetSeconds`, posé par
 * `ApplyOperations`). Le compte doit être celui d'un chauffeur ; une tournée
 * citée doit être l'une des siennes (relue au moment de l'application), quels
 * que soient son statut et sa date : elle n'est qu'un contexte, et une activité
 * envoyée hors ligne ne se perd pas parce que la tournée s'est terminée entre-temps.
 * `DriverActivityEndHandler` en hérite.
 */
readonly class DriverActivityStartHandler implements OperationHandler
{
    public function __construct(protected TourLines $lines, protected StartDriverActivity $start, protected EndDriverActivity $end) {}

    public function type(): string
    {
        return 'driver.activity.start';
    }

    public function apply(array $operation, CurrentMobileContext $context): OperationResult
    {
        $driver = $this->driver($context);
        $data = Validator::make((array) ($operation['payload'] ?? []), [
            'activityId' => ['required', 'string', 'uuid'], 'type' => ['required', 'string', Rule::in(ActivityTypes::codes())],
            'tourId' => ['nullable', 'string', 'ulid'],
        ], ['type.in' => 'Ce type d’activité n’est pas proposé.'])->validate();
        $tourId = isset($data['tourId']) ? $this->lines->driverReturnTour($context, $data['tourId'])->id : null;

        $activity = $this->start->execute($driver, $data['type'], strtolower($data['activityId']), $tourId,
            ApplyOperations::deviceTime($operation['occurredAtDevice'] ?? null), $operation['clockOffsetSeconds'] ?? null);

        return OperationResult::accepted(DriverActivities::row($activity), $activity->version);
    }

    /** Le chauffeur du compte : seul un chauffeur déclare ses activités. */
    protected function driver(CurrentMobileContext $context): Driver
    {
        return $context->driver() ?? throw new AccessDeniedHttpException('Seul un chauffeur déclare ses activités.');
    }
}
