<?php

declare(strict_types=1);

namespace App\Http\Requests\Api\V1\Collections;

use App\Shared\Http\Requests\ListRequest;

/**
 * Filtres communs aux encaissements et aux déclarations : `status` (un code), le service, l'encaissement, le chauffeur.
 */
class ListCollectionRequest extends ListRequest
{
    /**
     * @return array<string, array<int, mixed>>
     */
    public function rules(): array
    {
        return array_merge(parent::rules(), [
            'orderServiceId' => ['sometimes', 'ulid'],
            'collectionId' => ['sometimes', 'ulid'],
            'driverId' => ['sometimes', 'ulid'],
        ]);
    }
}
