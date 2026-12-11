<?php

declare(strict_types=1);

namespace Tests\Support\Mobile;

use App\Modules\Mobile\Services\CurrentMobileContext;
use App\Modules\Mobile\Sync\OperationHandler;
use App\Modules\Mobile\Sync\OperationResult;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use RuntimeException;

/**
 * Gestionnaire de test (`test.trouble`) : lève l'exception demandée, pour
 * vérifier comment le pipeline la classe.
 */
final class TroubleHandler implements OperationHandler
{
    public function type(): string
    {
        return 'test.trouble';
    }

    public function apply(array $operation, CurrentMobileContext $context): OperationResult
    {
        return match ($operation['payload']['mode'] ?? null) {
            'missing' => throw new ModelNotFoundException,
            'forbidden' => throw new AuthorizationException,
            'boom' => throw new RuntimeException('panne'),
            default => OperationResult::accepted(),
        };
    }
}
