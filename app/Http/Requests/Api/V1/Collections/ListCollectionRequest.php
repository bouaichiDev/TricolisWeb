<?php

declare(strict_types=1);

namespace App\Http\Requests\Api\V1\Collections;

use App\Shared\Http\Requests\ListRequest;

/**
 * Filtres des encaissements (et de leurs totaux) et des déclarations : `status` (un code), client, commande, service,
 * encaissement, chauffeur, fournisseur, période (`periodField` : création ou déclaration ; `from` / `to`, jours de
 * l'organisation), et les signaux `pendingReview`, `gap`, `possibleDuplicate`.
 */
class ListCollectionRequest extends ListRequest
{
    /**
     * @return array<string, array<int, mixed>>
     */
    public function rules(): array
    {
        return array_merge(parent::rules(), [
            'customerId' => ['sometimes', 'ulid'],
            'orderId' => ['sometimes', 'ulid'],
            'orderServiceId' => ['sometimes', 'ulid'],
            'collectionId' => ['sometimes', 'ulid'],
            'driverId' => ['sometimes', 'ulid'],
            'providerId' => ['sometimes', 'ulid'],
            'periodField' => ['sometimes', 'in:created_at,declared_at'],
            'from' => ['sometimes', 'date_format:Y-m-d'],
            'to' => ['sometimes', 'date_format:Y-m-d', 'after_or_equal:from'],
            'pendingReview' => ['sometimes', 'boolean'],
            'gap' => ['sometimes', 'boolean'],
            'possibleDuplicate' => ['sometimes', 'boolean'],
        ]);
    }
}
