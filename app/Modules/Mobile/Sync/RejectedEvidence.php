<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Mobile\Models\MobileOperation;
use App\Modules\Mobile\Services\CurrentMobileContext;

/**
 * Une preuve ou une livraison refusée définitivement reste la trace d'un fait du
 * terrain : le journal `mobile_operations` ne garde pas le contenu de l'opération,
 * et l'appareil finira par purger le sien. Une copie **minimisée** va donc à l'audit
 * (`mobile_operation.rejected`), dans la transaction de l'écriture au journal : sans
 * elle, l'opération reste en `retry`.
 *
 * Minimisation (`mobile.rejected_evidence`) : les seuls champs métier listés pour ce
 * type, valeurs simples et bornées, car un refus `invalid` n'a rien validé de ce que
 * l'appareil envoie. Le nom du destinataire y est : c'est la preuve. Des médias, un
 * simple compte, jamais d'empreinte, de signature ni de photo. Les autres types
 * d'opérations ne laissent pas leur contenu, et un `retry` n'est pas un refus :
 * l'appareil renverra.
 */
final readonly class RejectedEvidence
{
    public const string ACTION = 'mobile_operation.rejected';

    public function __construct(private WriteAuditLog $audit) {}

    /**
     * @param  array<string, mixed>  $operation
     * @param  list<array{0: string, 1: string}>  $references  ce que l'opération concerne (`OperationReferences`) : la rétention s'en sert quand le journal aura disparu
     */
    public function keep(array $operation, OperationResult $result, MobileOperation $journal, CurrentMobileContext $context, array $references = []): void
    {
        $rules = ((array) config('mobile.rejected_evidence.types'))[(string) $operation['type']] ?? null;
        if ($rules === null || $result->result === OperationResult::ACCEPTED) {
            return;
        }
        $payload = (array) ($operation['payload'] ?? []);

        $this->audit->execute($journal->organization_id, $context->user(), self::ACTION, $journal, null, [
            'operationId' => $operation['operationId'], 'type' => $operation['type'], 'tourId' => self::bounded($payload['tourId'] ?? null),
            'target' => $operation['target'] ?? null, 'occurredAtDevice' => $operation['occurredAtDevice'] ?? null,
            'result' => $result->result, 'code' => $result->payload['code'] ?? null,
            'fields' => self::fields($payload, (array) $rules['fields']), 'media' => self::media($payload, (array) $rules['media']),
            'references' => array_map(static fn (array $reference): array => ['type' => $reference[0], 'id' => $reference[1]], $references),
        ], null, request()->ip());
    }

    /**
     * @param  array<string, mixed>  $payload
     * @param  list<string>  $fields
     * @return array<string, bool|float|int|string>
     */
    private static function fields(array $payload, array $fields): array
    {
        $kept = array_map(self::bounded(...), array_intersect_key($payload, array_flip($fields)));

        return array_filter($kept, static fn (mixed $value): bool => $value !== null);
    }

    /**
     * @param  array<string, mixed>  $payload
     * @param  array<string, string>  $media  libellé => champ de l'opération
     * @return array<string, int>
     */
    private static function media(array $payload, array $media): array
    {
        return array_map(static fn (string $field): int => count(array_filter((array) ($payload[$field] ?? []))), $media);
    }

    private static function bounded(mixed $value): bool|float|int|string|null
    {
        if (is_string($value)) {
            return mb_substr($value, 0, (int) config('mobile.rejected_evidence.max_field_length', 500));
        }

        return is_scalar($value) ? $value : null;
    }
}
