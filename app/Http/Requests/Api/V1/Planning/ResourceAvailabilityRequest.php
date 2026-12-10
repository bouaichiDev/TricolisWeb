<?php

declare(strict_types=1);

namespace App\Http\Requests\Api\V1\Planning;

use App\Modules\Resources\Enums\ResourceType;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/** Filtres de la vue de disponibilité des ressources : un type et un jour. */
class ResourceAvailabilityRequest extends FormRequest
{
    /**
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'type' => ['required', 'string', Rule::enum(ResourceType::class)],
            'date' => ['required', 'date_format:Y-m-d'],
            'depotId' => ['sometimes', 'nullable', 'string', 'size:26'],
        ];
    }

    public function messages(): array
    {
        return [
            'type.required' => 'Le type de ressource est obligatoire.',
            'type.enum' => 'Ce type de ressource n’existe pas.',
            'date.required' => 'La date est obligatoire.',
            'date.date_format' => 'La date doit être au format AAAA-MM-JJ.',
            'depotId.size' => 'Ce dépôt n’existe pas.',
        ];
    }
}
