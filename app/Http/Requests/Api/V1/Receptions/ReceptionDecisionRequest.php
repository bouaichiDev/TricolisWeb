<?php

declare(strict_types=1);

namespace App\Http\Requests\Api\V1\Receptions;

use Illuminate\Foundation\Http\FormRequest;

/**
 * Clôturer (`partial`, et le motif `reason` d'une clôture partielle) ou rouvrir
 * (`reason`, 3 à 500 caractères) une réception : chaque champ validé en forme
 * avant d'atteindre l'Action. Le back-office n'a pas de pavé : pas de signature.
 */
class ReceptionDecisionRequest extends FormRequest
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
        return $this->route()?->getName() === 'receptions.reopen'
            ? ['reason' => ['required', 'string', 'min:3', 'max:500']]
            : ['partial' => ['sometimes', 'boolean'], 'reason' => ['nullable', 'string', 'max:500']];
    }
}
