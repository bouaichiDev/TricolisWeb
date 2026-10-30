<?php

declare(strict_types=1);

namespace App\Http\Requests\Api\V1\Receptions;

use Illuminate\Foundation\Http\FormRequest;

/**
 * Le constat d'un colis, par code-barres scanné ou par lien. Présence et état
 * sont validés ici en forme ; leur cohérence l'est par l'Action.
 */
class CheckReceptionPackageRequest extends FormRequest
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
        return [
            'packageBarcode' => ['required_without:receptionPackageId', 'nullable', 'string', 'max:128'],
            'receptionPackageId' => ['required_without:packageBarcode', 'nullable', 'string', 'ulid'],
            'presence' => ['required', 'string', 'in:received,missing'],
            'condition' => ['nullable', 'string', 'in:unknown,intact,damaged'],
            'comment' => ['nullable', 'string', 'max:500'],
            'expectedVersion' => ['nullable', 'integer', 'min:1'],
        ];
    }
}
