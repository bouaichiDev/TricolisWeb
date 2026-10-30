<?php

declare(strict_types=1);

namespace App\Http\Requests\Api\V1\Receptions;

use Illuminate\Foundation\Http\FormRequest;

/**
 * Clôturer (`partial`) ou rouvrir (`reason`, 3 à 500 caractères) une
 * réception : chaque champ validé en forme avant d'atteindre l'Action.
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
            : ['partial' => ['sometimes', 'boolean']];
    }
}
