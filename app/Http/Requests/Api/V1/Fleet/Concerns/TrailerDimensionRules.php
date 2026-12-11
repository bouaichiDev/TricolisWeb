<?php

declare(strict_types=1);

namespace App\Http\Requests\Api\V1\Fleet\Concerns;

/**
 * Bornes des dimensions d'une remorque, communes à la création et à la
 * modification. Elles suivent les colonnes SQL : au-delà, MySQL lèverait une
 * erreur 500 au lieu d'un 422.
 */
trait TrailerDimensionRules
{
    /**
     * @return array<string, array<int, mixed>>
     */
    protected function dimensionRules(): array
    {
        return [
            'grossWeightKg' => ['nullable', 'integer', 'min:0', 'max:4294967295'],
            'lengthM' => ['nullable', 'numeric', 'min:0', 'max:999.99'],
            'widthM' => ['nullable', 'numeric', 'min:0', 'max:99.99'],
            'heightM' => ['nullable', 'numeric', 'min:0', 'max:99.99'],
            'floorLengthM' => ['nullable', 'numeric', 'min:0', 'max:999.99'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'grossWeightKg.max' => 'Le poids total ne peut pas dépasser 4 294 967 295 kg.',
            'lengthM.max' => 'La longueur ne peut pas dépasser 999,99 m.',
            'widthM.max' => 'La largeur ne peut pas dépasser 99,99 m.',
            'heightM.max' => 'La hauteur ne peut pas dépasser 99,99 m.',
            'floorLengthM.max' => 'La longueur de plancher ne peut pas dépasser 999,99 m.',
        ];
    }
}
