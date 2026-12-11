<?php

declare(strict_types=1);

namespace App\Http\Requests\Api\V1\Receptions;

use Illuminate\Foundation\Http\FormRequest;

/**
 * Association exceptionnelle d'un colis existant à la réception : son code-barres,
 * le motif, éventuellement une ligne de sa commande et la quantité affectée, et le
 * colis inconnu signalé qu'elle résout. Les contrôles métier sont dans l'Action.
 */
class LinkPackageExceptionallyRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /**
     * @return array<string, list<string>>
     */
    public function rules(): array
    {
        return [
            'packageBarcode' => ['required', 'string', 'max:128'],
            'reason' => ['required', 'string', 'min:3', 'max:1000'],
            'orderLineId' => ['nullable', 'ulid'],
            'quantity' => ['required_with:orderLineId', 'nullable', 'numeric', 'gt:0'],
            'receptionExceptionId' => ['nullable', 'ulid'],
        ];
    }
}
