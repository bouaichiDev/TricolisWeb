<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync\Handlers;

use App\Modules\Drivers\Models\DriverActivity;
use App\Modules\Mobile\Services\CurrentMobileContext;
use App\Modules\Mobile\Sync\ApplyOperations;
use App\Modules\Mobile\Sync\DriverActivities;
use App\Modules\Mobile\Sync\OperationResult;
use Illuminate\Support\Facades\Validator;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

/**
 * `driver.activity.end` : le chauffeur termine l'une de **ses** activités,
 * retrouvée par sa clé client ; celle d'un autre chauffeur « n'existe » pas.
 * Voir `DriverActivityStartHandler`.
 */
final readonly class DriverActivityEndHandler extends DriverActivityStartHandler
{
    public function type(): string
    {
        return 'driver.activity.end';
    }

    public function apply(array $operation, CurrentMobileContext $context): OperationResult
    {
        $driver = $this->driver($context);
        $data = Validator::make((array) ($operation['payload'] ?? []), ['activityId' => ['required', 'string', 'uuid']])->validate();
        $activity = DriverActivity::where('organization_id', $context->organizationId())->where('driver_id', $driver->id)
            ->where('client_reference', strtolower($data['activityId']))->first()
            ?? throw new NotFoundHttpException('Activité introuvable.');

        $activity = $this->end->execute($activity, ApplyOperations::deviceTime($operation['occurredAtDevice'] ?? null), $operation['clockOffsetSeconds'] ?? null);

        return OperationResult::accepted(DriverActivities::row($activity), $activity->version);
    }
}
