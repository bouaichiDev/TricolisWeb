<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync\Handlers;

use App\Modules\Mobile\Services\CurrentMobileContext;
use App\Modules\Mobile\Sync\OperationHandler;
use App\Modules\Mobile\Sync\OperationResult;

/**
 * `device.heartbeat` : l'appareil signale qu'il est vivant et quand il a
 * travaillé. Sert aussi à éprouver le protocole sans toucher au métier.
 */
final class DeviceHeartbeat implements OperationHandler
{
    public function type(): string
    {
        return 'device.heartbeat';
    }

    public function apply(array $operation, CurrentMobileContext $context): OperationResult
    {
        $context->device()->forceFill(['last_seen_at' => now()])->saveQuietly();

        return OperationResult::accepted(['deviceId' => $context->device()->id]);
    }
}
