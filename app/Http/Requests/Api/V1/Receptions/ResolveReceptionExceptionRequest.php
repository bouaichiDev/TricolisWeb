<?php

declare(strict_types=1);

namespace App\Http\Requests\Api\V1\Receptions;

use App\Modules\Receptions\Support\ExceptionCodes;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/**
 * Traiter un colis inconnu : l'issue (`receptions.exceptions.outcomes`) et une
 * note facultative. Le droit et le périmètre sont vérifiés par le contrôleur.
 */
class ResolveReceptionExceptionRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /**
     * @return array<string, list<mixed>>
     */
    public function rules(): array
    {
        return [
            'outcome' => ['required', 'string', Rule::in(ExceptionCodes::outcomes())],
            'note' => ['nullable', 'string', 'max:500'],
        ];
    }
}
