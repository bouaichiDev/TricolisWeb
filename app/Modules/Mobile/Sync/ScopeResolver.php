<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync;

use App\Modules\Mobile\Services\CurrentMobileContext;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\JsonResponse;

/**
 * Le périmètre d'une synchronisation : `depot:<id>` (un dépôt que
 * l'utilisateur sert) ou `driver` (ses tournées). Tout autre périmètre, ou un
 * dépôt non servi, répond 403 `scope_revoked` : l'application efface alors son
 * cache de ce périmètre, et elle seule le fait sur ce code explicite.
 */
final class ScopeResolver
{
    public const string REVOKED = 'scope_revoked';

    /**
     * @return array{kind: 'depot', depotId: string}|array{kind: 'driver', driverId: string}
     */
    public function resolve(string $scope, CurrentMobileContext $context): array
    {
        if (str_starts_with($scope, 'depot:')) {
            $depotId = substr($scope, 6);

            if (in_array($depotId, $context->depotIds(), true)) {
                return ['kind' => 'depot', 'depotId' => $depotId];
            }
        }

        if ($scope === 'driver' && ($driver = $context->driver()) !== null) {
            return ['kind' => 'driver', 'driverId' => $driver->id];
        }

        throw new HttpResponseException(response()->json(
            ['message' => 'Ce périmètre ne vous est pas ouvert.', 'code' => self::REVOKED],
            JsonResponse::HTTP_FORBIDDEN,
        ));
    }
}
