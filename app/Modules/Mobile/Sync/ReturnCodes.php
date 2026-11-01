<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync;

/**
 * Les codes `order_service_package` du retour de tournée, lus en
 * configuration (`mobile.returns`, `mobile.driver.delivery.delivered`) —
 * jamais écrits en dur dans les gestionnaires.
 */
final class ReturnCodes
{
    /** @var array<string, string> */
    public const array MESSAGES = ['reason.required' => 'Précisez le motif : il est obligatoire pour cet état.'];

    /**
     * @return array{returnable: list<string>, unloaded: string, returned: string, delivered: string}
     */
    public static function all(): array
    {
        return [
            'returnable' => array_values((array) config('mobile.returns.returnable')),
            'unloaded' => (string) config('mobile.returns.unloaded'),
            'returned' => (string) config('mobile.returns.returned'),
            'delivered' => (string) config('mobile.driver.delivery.delivered'),
        ];
    }

    /**
     * Les règles d'un état constaté (configuré) et de son motif, exigé pour certains états.
     *
     * @param  array<string, mixed>  $payload
     * @return array<string, mixed>
     */
    public static function conditionRules(array $payload): array
    {
        $needsReason = in_array($payload['condition'] ?? null, (array) config('mobile.returns.reason_conditions'), true);

        return [
            'condition' => ['required', 'string', 'in:'.implode(',', array_keys((array) config('mobile.returns.conditions')))],
            'reason' => [$needsReason ? 'required' : 'nullable', 'string', 'max:2000'],
            'photoSha256s' => ['array', 'max:5'], 'photoSha256s.*' => ['string', 'size:64'],
        ];
    }
}
