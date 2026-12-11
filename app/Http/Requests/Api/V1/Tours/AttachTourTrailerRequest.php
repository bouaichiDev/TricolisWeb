<?php

declare(strict_types=1);

namespace App\Http\Requests\Api\V1\Tours;

use Illuminate\Foundation\Http\FormRequest;

/**
 * Attelage d'une remorque : seul l'identifiant est attendu, le périmètre et la
 * compatibilité sont vérifiés par l'Action.
 */
class AttachTourTrailerRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /**
     * @return array<string, array<int, mixed>>
     */
    public function rules(): array
    {
        return ['trailerId' => ['required', 'ulid']];
    }
}
