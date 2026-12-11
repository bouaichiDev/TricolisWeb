<?php

declare(strict_types=1);

namespace App\Http\Requests\Api\V1\Receptions;

use Illuminate\Foundation\Http\FormRequest;

/**
 * Réception exceptionnelle (transport non annoncé) : client, dépôt, numéro
 * facultatif, arrivée prévue, motif obligatoire et transport entrant. Le droit,
 * l'organisation et le périmètre de dépôt sont vérifiés par contrôleur et Action.
 */
class StoreExceptionalReceptionRequest extends FormRequest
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
            'customerId' => ['required', 'ulid'],
            'depotId' => ['required', 'ulid'],
            'externalNumber' => ['nullable', 'string', 'max:64'],
            'expectedAt' => ['nullable', 'date'],
            'reason' => ['required', 'string', 'min:3', 'max:1000'],
            'incomingTransport' => ['nullable', 'array:truckPlate,driverName,carrier'],
            'incomingTransport.truckPlate' => ['nullable', 'string', 'max:32'],
            'incomingTransport.driverName' => ['nullable', 'string', 'max:120'],
            'incomingTransport.carrier' => ['nullable', 'string', 'max:120'],
        ];
    }
}
