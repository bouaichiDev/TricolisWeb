<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync;

use App\Modules\Mobile\Models\MobileOperation;
use App\Modules\Mobile\Services\CurrentMobileContext;
use Illuminate\Support\Facades\DB;

/**
 * Enregistre une réponse définitive : la ligne du journal, gardée pour le rejeu, ce que l'opération concerne réellement
 * (`OperationReferences`, pour la rétention), et la trace d'une preuve refusée (`RejectedEvidence`). Dans la transaction de l'écriture métier.
 */
final readonly class OperationJournal
{
    public function __construct(private RejectedEvidence $evidence) {}

    /**
     * @param  array<string, mixed>  $operation
     * @return array<string, mixed>
     */
    public function record(array $operation, CurrentMobileContext $context, OperationResult $result): array
    {
        $response = $result->toResponse((string) $operation['operationId']);

        $journal = MobileOperation::create([
            'operation_id' => $operation['operationId'], 'device_id' => $context->device()->id, 'user_id' => $context->user()->id,
            'organization_id' => $context->organizationId(), 'type' => $operation['type'],
            'target_type' => $operation['target']['type'] ?? null, 'target_id' => $operation['target']['id'] ?? null,
            'occurred_at_device' => ApplyOperations::deviceTime($operation['occurredAtDevice'] ?? null),
            'received_at' => now(), 'result' => $result->result, 'response' => $response, 'entity_version' => $result->version,
        ]);
        $references = OperationReferences::of($operation, $context->organizationId());
        DB::table('mobile_operation_references')->insert(array_map(static fn (array $reference): array => [
            'mobile_operation_id' => $journal->id, 'entity_type' => $reference[0], 'entity_id' => $reference[1],
        ], $references));
        $this->evidence->keep($operation, $result, $journal, $context, $references);

        return $response;
    }
}
