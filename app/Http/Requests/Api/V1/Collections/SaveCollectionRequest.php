<?php

declare(strict_types=1);

namespace App\Http\Requests\Api\V1\Collections;

use Illuminate\Foundation\Http\FormRequest;

/**
 * L'attendu d'un service : un montant à deux décimales au plus, jamais arrondi. Sans devise, celle de la commande.
 */
class SaveCollectionRequest extends FormRequest
{
    /**
     * @return array<string, array<int, string>>
     */
    public function rules(): array
    {
        return [
            'expectedAmount' => ['required', 'numeric', 'gt:0', 'regex:/^\d{1,10}(\.\d{1,2})?$/'],
            'currencyCode' => ['sometimes', 'nullable', 'string', 'size:3', 'alpha'],
            'beneficiary' => ['sometimes', 'nullable', 'string', 'max:255'],
            'reference' => ['sometimes', 'nullable', 'string', 'max:255'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return ['expectedAmount.gt' => 'Le montant attendu doit être supérieur à zéro.', 'expectedAmount.regex' => 'Le montant a au plus deux décimales.'];
    }
}
