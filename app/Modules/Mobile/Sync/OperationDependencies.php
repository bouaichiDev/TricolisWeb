<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync;

use App\Modules\Mobile\Models\MobileOperation;
use App\Modules\Mobile\Services\CurrentMobileContext;

/**
 * Ce qu'une opération attend des précédentes, avant d'être appliquée :
 *
 * - `dependsOn` : elles doivent avoir été **acceptées** ; rejetée, l'opération
 *   l'est aussi (`dependency_failed`) ; pas encore arrivée, elle attend ;
 * - `waitsFor` : l'ordre seul — elles doivent avoir une réponse enregistrée,
 *   **quelle qu'elle soit**. Une activité peut ainsi suivre la fin de la
 *   précédente sans se perdre si cette fin est refusée, et sans passer devant
 *   si cette fin n'a reçu qu'un `retry` (un `retry` n'est jamais enregistré).
 *   L'appareil n'y cite que des opérations encore en attente chez lui : celle
 *   qu'il a abandonnée n'arrivera jamais.
 */
final class OperationDependencies
{
    public const string PENDING = 'pending';

    public const string FAILED = 'failed';

    /**
     * @param  array<string, mixed>  $operation
     * @param  array<string, bool>  $accepted  les réponses du lot en cours
     */
    public static function verdict(array $operation, CurrentMobileContext $context, array $accepted): ?string
    {
        $waits = array_map(strval(...), (array) ($operation['waitsFor'] ?? []));
        $depends = array_map(strval(...), (array) ($operation['dependsOn'] ?? []));
        $earlier = array_values(array_diff([...$waits, ...$depends], array_keys($accepted)));
        // Une seule lecture : une fin de déchargement cite chacun de ses colis, parfois deux cents.
        $journal = $earlier === [] ? [] : MobileOperation::whereIn('operation_id', $earlier)->where('user_id', $context->user()->id)
            ->where('organization_id', $context->organizationId())->pluck('result', 'operation_id')->all();
        $outcome = static fn (string $id): bool|string|null => $accepted[$id] ?? $journal[$id] ?? null;

        foreach ($waits as $id) {
            if ($outcome($id) === null) {
                return self::PENDING;
            }
        }
        foreach ($depends as $id) {
            $result = $outcome($id);
            if ($result === null) {
                return self::PENDING;
            }
            if ($result !== true && $result !== OperationResult::ACCEPTED) {
                return self::FAILED;
            }
        }

        return null;
    }
}
