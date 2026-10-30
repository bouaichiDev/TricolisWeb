<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync;

use App\Modules\Mobile\Models\MobileOperation;
use App\Modules\Mobile\Services\CurrentMobileContext;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;
use Throwable;

/**
 * Applique un lot d'opérations d'un appareil, dans l'ordre reçu.
 *
 * - Un `operationId` déjà enregistré pour ce compte rend sa réponse, sans
 *   rien réécrire ; pour un autre compte : `operation_id_taken`.
 * - Une dépendance non acceptée rejette l'opération (`dependency_failed`).
 * - Chaque opération a sa transaction : l'écriture métier et son entrée au
 *   journal sont validées ensemble, ou pas du tout.
 * - Refus métier (validation, introuvable) : rejet définitif, enregistré.
 *   Panne imprévue : `retry`, **non** enregistrée — l'appareil renverra.
 */
final readonly class ApplyOperations
{
    public function __construct(private OperationRegistry $registry) {}

    /**
     * @param  list<array<string, mixed>>  $operations
     * @return list<array<string, mixed>>
     */
    public function execute(array $operations, CurrentMobileContext $context): array
    {
        $accepted = [];
        $results = [];

        foreach ($operations as $operation) {
            $response = $this->one($operation, $context, $accepted);
            $accepted[$operation['operationId']] = $response['result'] === OperationResult::ACCEPTED;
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
            return $known->user_id === $context->user()->id
                ? OperationResult::canonical((array) $known->response)
                : OperationResult::rejected('operation_id_taken', 'Cet identifiant d’opération est déjà utilisé.')->toResponse($id);
        }

        try {
            return DB::transaction(fn (): array => $this->record($operation, $context, $this->resolve($operation, $context, $accepted)));
        } catch (UniqueConstraintViolationException) {
            // Le même envoi est arrivé deux fois en même temps : l'autre a gagné.
            return OperationResult::canonical((array) MobileOperation::where('operation_id', $id)->value('response'));
        } catch (Throwable $exception) {
            report($exception);

            return ['operationId' => $id, 'result' => 'retry', 'code' => 'server_error', 'message' => 'Réessayez plus tard.'];
        }
    }

    /**
     * @param  array<string, mixed>  $operation
     * @param  array<string, bool>  $accepted
     */
    private function resolve(array $operation, CurrentMobileContext $context, array $accepted): OperationResult
    {
        foreach ((array) ($operation['dependsOn'] ?? []) as $dependency) {
            $ok = $accepted[$dependency] ?? MobileOperation::where('operation_id', $dependency)
                ->where('user_id', $context->user()->id)->where('result', OperationResult::ACCEPTED)->exists();

            if (! $ok) {
                return OperationResult::rejected('dependency_failed', 'Une opération dont celle-ci dépend n’a pas été acceptée.');
            }
        }

        $handler = $this->registry->find((string) $operation['type']);

        if ($handler === null) {
            return OperationResult::rejected('unknown_type', 'Ce type d’opération n’est pas pris en charge.');
        }

        try {
            return DB::transaction(static fn (): OperationResult => $handler->apply($operation, $context));
        } catch (ValidationException $exception) {
            return OperationResult::rejected('invalid', $exception->getMessage(), $exception->errors());
        } catch (HttpExceptionInterface $exception) {
            return OperationResult::rejected($exception->getStatusCode() === 404 ? 'not_found' : 'forbidden', $exception->getMessage() ?: 'Refusé.');
        }
    }

    /**
     * @param  array<string, mixed>  $operation
     * @return array<string, mixed>
     */
    private function record(array $operation, CurrentMobileContext $context, OperationResult $result): array
    {
        $response = $result->toResponse((string) $operation['operationId']);

        MobileOperation::create([
            'operation_id' => $operation['operationId'], 'device_id' => $context->device()->id, 'user_id' => $context->user()->id,
            'organization_id' => $context->organizationId(), 'type' => $operation['type'],
            'target_type' => $operation['target']['type'] ?? null, 'target_id' => $operation['target']['id'] ?? null,
            'occurred_at_device' => isset($operation['occurredAtDevice']) ? Carbon::parse($operation['occurredAtDevice']) : null,
            'received_at' => now(), 'result' => $result->result, 'response' => $response, 'entity_version' => $result->version,
        ]);

        return $response;
    }
}
