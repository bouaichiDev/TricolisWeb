<?php

declare(strict_types=1);

namespace App\Http\Requests\Api\V1\Receptions;

use Illuminate\Foundation\Http\FormRequest;

/**
 * Colis exceptionnel (colis physique sans fiche) : commande existante du client,
 * code-barres, motif obligatoire ; le colis inconnu signalé qu'il résout, s'il y
 * en a un. Unicité du code et appartenance de la commande : vérifiées par l'Action.
 */
class StoreExceptionalPackageRequest extends FormRequest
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
            'orderId' => ['required', 'ulid'],
            'barcode' => ['required', 'string', 'max:128'],
            'reason' => ['required', 'string', 'min:3', 'max:1000'],
            'description' => ['nullable', 'string', 'max:255'],
            'reference' => ['nullable', 'string', 'max:255'],
            'weight' => ['nullable', 'numeric', 'min:0', 'max:999999'],
            'receptionExceptionId' => ['nullable', 'ulid'],
        ];
    }
}
