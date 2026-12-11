<?php

declare(strict_types=1);

namespace App\Http\Requests\Api\V1\Tours;

use Illuminate\Foundation\Http\FormRequest;

/** Embarquement d'un engin : seul l'identifiant est attendu, l'Action vérifie le reste. */
class LoadHandlingEquipmentRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /** @return array<string, array<int, mixed>> */
    public function rules(): array
    {
        return ['handlingEquipmentId' => ['required', 'ulid']];
    }
}
