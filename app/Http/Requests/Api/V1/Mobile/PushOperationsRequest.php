<?php

declare(strict_types=1);

namespace App\Http\Requests\Api\V1\Mobile;

use Illuminate\Foundation\Http\FormRequest;

/**
 * Un lot d'opérations du protocole mobile (200 opérations au plus). La forme
 * est validée ici ; le sens, par chaque gestionnaire.
 * `sentAtDevice` (facultatif) : l'heure de l'appareil à l'envoi, d'où le serveur
 * déduit l'écart de son horloge (`ApplyOperations`). Une opération peut dépendre
 * de tout un lot : une fin de déchargement cite chacun de ses colis.
 */
class PushOperationsRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /**
     * @return array<string, array<int, string>>
     */
    public function rules(): array
    {
        $max = (int) config('mobile.sync.max_operations', 200);

        return [
            // La plage servie est vérifiée avant (`mobile.protocol`) : ici, seulement la forme.
            'protocol' => ['required', 'integer'],
            'sentAtDevice' => ['nullable', 'date'],
            'operations' => ['required', 'array', 'min:1', "max:{$max}"],
            'operations.*.operationId' => ['required', 'uuid', 'distinct'],
            'operations.*.type' => ['required', 'string', 'max:64'],
            'operations.*.target' => ['nullable', 'array'],
            'operations.*.target.type' => ['nullable', 'string', 'max:64'],
            'operations.*.target.id' => ['nullable', 'string', 'max:26'],
            'operations.*.payload' => ['nullable', 'array'],
            'operations.*.dependsOn' => ['nullable', 'array', "max:{$max}"],
            'operations.*.dependsOn.*' => ['uuid'],
            'operations.*.waitsFor' => ['nullable', 'array', "max:{$max}"],
            'operations.*.waitsFor.*' => ['uuid'],
            'operations.*.occurredAtDevice' => ['nullable', 'date'],
            'operations.*.entityVersion' => ['nullable', 'integer', 'min:1'],
        ];
    }
}
