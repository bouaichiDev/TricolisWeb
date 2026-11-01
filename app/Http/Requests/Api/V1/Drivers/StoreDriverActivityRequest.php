<?php

declare(strict_types=1);

namespace App\Http\Requests\Api\V1\Drivers;

use App\Modules\Drivers\Support\ActivityTypes;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/**
 * Création d'une activité oubliée par le chauffeur : son type, son début, sa
 * fin (absente, l'activité reste ouverte), et un motif, toujours.
 */
class StoreDriverActivityRequest extends FormRequest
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
            'type' => ['required', 'string', Rule::in(ActivityTypes::codes())],
            'startedAt' => ['required', 'date'],
            'endedAt' => ['nullable', 'date', 'after_or_equal:startedAt'],
            'reason' => ['required', 'string', 'max:2000'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'type.in' => 'Ce type d’activité n’est pas proposé.',
            'endedAt.after_or_equal' => 'La fin doit suivre le début.',
            'reason.required' => 'Précisez le motif de la création.',
        ];
    }
}
