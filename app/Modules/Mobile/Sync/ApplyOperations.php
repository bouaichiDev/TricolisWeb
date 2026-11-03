<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync;

use App\Modules\Mobile\Models\MobileOperation;
use App\Modules\Mobile\Services\CurrentMobileContext;
use App\Modules\Tours\Exceptions\TourReserved;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Config;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;
use Throwable;

/**
 * Applique un lot d'opérations d'un appareil, dans l'ordre reçu.
 *
 * - Un `operationId` déjà enregistré pour ce compte et cette organisation
 *   rend sa réponse, sans rien réécrire ; sinon : `operation_id_taken`.
 * - Une dépendance rejetée rejette l'opération (`dependency_failed`) ; une
 *   dépendance encore inconnue (envoi précédent en `retry`) donne `retry`.
 *   `waitsFor` tient l'ordre sans lier les résultats (`OperationDependencies`).
 * - Chaque opération a sa transaction : l'écriture métier et son entrée au
 *   journal sont validées ensemble, ou pas du tout.
 * - Refus métier (validation, introuvable, interdit) : rejet définitif, enregistré.
 *   Panne imprévue : `retry`, **non** enregistrée — l'appareil renverra. Une preuve
 *   ou une livraison refusée laisse une copie minimisée à l'audit (`RejectedEvidence`).
 * - Après un `retry`, le reste du lot répond `retry` sans être appliqué :
 *   l'ordre de l'appareil est tenu. De même une fois écoulé
 *   `mobile.sync.time_budget_seconds` : un lot ne heurte pas la limite d'exécution
 *   de PHP, et une opération au moins avance à chaque envoi.
 * - L'écart d'horloge de l'appareil (`sentAtDevice`) est posé sur chaque
 *   opération (`clockOffsetSeconds`, secondes à ajouter à ses heures) : calculé
 *   ici, jamais reçu de l'appareil. Absent : ancien client, écart inconnu.
 */
final readonly class ApplyOperations
{
    private const string RETRY = 'retry';

    public function __construct(private OperationRegistry $registry, private RejectedEvidence $evidence) {}

    /**
     * @param  list<array<string, mixed>>  $operations
     * @return list<array<string, mixed>>
     */
    public function execute(array $operations, CurrentMobileContext $context, mixed $sentAtDevice = null): array
    {
        $sentAt = self::deviceTime($sentAtDevice);
        $offset = $sentAt === null ? null : (int) $sentAt->diffInSeconds(now(), false);
        $accepted = [];
        $results = [];
        $held = false;
        $deadline = hrtime(true) + Config::integer('mobile.sync.time_budget_seconds', 20) * 1_000_000_000;

        foreach ($operations as $operation) {
            $response = $held
                ? self::retry((string) $operation['operationId'], 'held', 'Une opération précédente doit d’abord passer.')
                : $this->one([...$operation, 'clockOffsetSeconds' => $offset], $context, $accepted);
            $accepted[$operation['operationId']] = $response['result'] === OperationResult::ACCEPTED;
            $held = $held || $response['result'] === self::RETRY || hrtime(true) >= $deadline;
            $results[] = $response;
        }

        return $results;
    }

    /**
     * @param  array<string, mixed>  $operation
     * @param  array<string, bool>  $accepted
     * @return array<string, mixed>
     */
    private function one(array $operation, CurrentMobileContext $context, array $accepted): array
    {
        $id = (string) $operation['operationId'];
        $known = MobileOperation::where('operation_id', $id)->first();

        if ($known !== null) {
            return $this->replay($known, $id, $context);
        }

        try {
            return DB::transaction(function () use ($operation, $context, $accepted): array {
                $resolved = $this->resolve($operation, $context, $accepted);

                return $resolved instanceof OperationResult ? $this->record($operation, $context, $resolved) : $resolved;
            });
        } catch (UniqueConstraintViolationException) {
            // Le même envoi est arrivé deux fois en même temps : l'autre a gagné.
            $winner = MobileOperation::where('operation_id', $id)->first();

            return $winner === null ? self::retry($id, 'server_error', 'Réessayez plus tard.') : $this->replay($winner, $id, $context);
        } catch (Throwable $exception) {
            report($exception);

            return self::retry($id, 'server_error', 'Réessayez plus tard.');
        }
    }

    /**
     * @param  array<string, mixed>  $operation
     * @param  array<string, bool>  $accepted
     * @return OperationResult|array<string, mixed> un résultat à enregistrer, ou un `retry` qui ne l'est pas
     */
    private function resolve(array $operation, CurrentMobileContext $context, array $accepted): OperationResult|array
    {
        $verdict = OperationDependencies::verdict($operation, $context, $accepted);
        if ($verdict === OperationDependencies::PENDING) {
            return self::retry((string) $operation['operationId'], 'dependency_pending', 'Une opération dont celle-ci dépend n’est pas encore arrivée.');
        }
        if ($verdict === OperationDependencies::FAILED) {
            return OperationResult::rejected('dependency_failed', 'Une opération dont celle-ci dépend n’a pas été acceptée.');
        }

        $handler = $this->registry->find((string) $operation['type']);

        if ($handler === null) {
            return OperationResult::rejected('unknown_type', 'Ce type d’opération n’est pas pris en charge.');
        }

        try {
            return DB::transaction(static fn (): OperationResult => $handler->apply($operation, $context));
        } catch (TourReserved $exception) {
            // Refus temporaire : l'appareil réessaiera, rien de ce qui suit n'est perdu.
            return self::retry((string) $operation['operationId'], 'reserved', $exception->getMessage());
        } catch (ValidationException $exception) {
            return OperationResult::rejected('invalid', $exception->getMessage(), $exception->errors());
        } catch (HttpExceptionInterface $exception) {
            return OperationResult::rejected($exception->getStatusCode() === 404 ? 'not_found' : 'forbidden', $exception->getMessage() ?: 'Refusé.');
        } catch (ModelNotFoundException) {
            return OperationResult::rejected('not_found', 'Introuvable.');
        } catch (AuthorizationException) {
            return OperationResult::rejected('forbidden', 'Refusé.');
        }
    }

    /**
     * Rejeu d'une opération déjà enregistrée : la réponse d'origine, au seul
     * compte qui l'a envoyée, dans la même organisation.
     *
     * @return array<string, mixed>
     */
    private function replay(MobileOperation $known, string $id, CurrentMobileContext $context): array
    {
        return $known->user_id === $context->user()->id && $known->organization_id === $context->organizationId()
            ? OperationResult::canonical((array) $known->response)
            : OperationResult::rejected('operation_id_taken', 'Cet identifiant d’opération est déjà utilisé.')->toResponse($id);
    }

    /**
     * @param  array<string, mixed>  $operation
     * @return array<string, mixed>
     */
    private function record(array $operation, CurrentMobileContext $context, OperationResult $result): array
    {
        $response = $result->toResponse((string) $operation['operationId']);

        $journal = MobileOperation::create([
            'operation_id' => $operation['operationId'], 'device_id' => $context->device()->id, 'user_id' => $context->user()->id,
            'organization_id' => $context->organizationId(), 'type' => $operation['type'],
            'target_type' => $operation['target']['type'] ?? null, 'target_id' => $operation['target']['id'] ?? null,
            'occurred_at_device' => self::deviceTime($operation['occurredAtDevice'] ?? null),
            'received_at' => now(), 'result' => $result->result, 'response' => $response, 'entity_version' => $result->version,
        ]);
        $this->evidence->keep($operation, $result, $journal, $context);

        return $response;
    }

    /**
     * @return array<string, mixed>
     */
    private static function retry(string $id, string $code, string $message): array
    {
        return ['operationId' => $id, 'result' => self::RETRY, 'code' => $code, 'message' => $message];
    }

    /**
     * L'heure de l'appareil, si elle est plausible : une horloge déréglée ne fait pas échouer l'envoi.
     * En UTC : Eloquent écrit l'heure telle quelle, sans convertir un décalage (« 07:42+01:00 » serait stocké 07:42).
     */
    public static function deviceTime(mixed $value): ?Carbon
    {
        try {
            $at = is_string($value) ? Carbon::parse($value)->utc() : null;
        } catch (Throwable) {
            return null;
        }

        return $at !== null && $at->isAfter('2020-01-01') && $at->isBefore(now()->addDay()) ? $at : null;
    }
}
