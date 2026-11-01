<?php

declare(strict_types=1);

namespace App\Http\Requests\Api\V1\Drivers;

use Illuminate\Foundation\Http\FormRequest;

/**
 * Correction des heures d'une activité du chauffeur : début, fin (absente,
 * l'activité reste ouverte), et un motif, toujours.
 */
class CorrectDriverActivityRequest extends FormRequest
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
        return [
            'startedAt' => ['required', 'date'],
            'endedAt' => ['present', 'nullable', 'date', 'after_or_equal:startedAt'],
            'reason' => ['required', 'string', 'max:2000'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'endedAt.after_or_equal' => 'La fin doit suivre le début.',
            'reason.required' => 'Précisez le motif de la correction.',
        ];
    }
}
