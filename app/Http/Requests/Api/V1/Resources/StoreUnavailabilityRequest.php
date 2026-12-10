<?php

declare(strict_types=1);

namespace App\Http\Requests\Api\V1\Resources;

use Illuminate\Foundation\Http\FormRequest;

/** Indisponibilité : instants ISO 8601 avec décalage horaire obligatoire. */
class StoreUnavailabilityRequest extends FormRequest
{
    private const string ISO = '/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/';

    public function authorize(): bool
    {
        return true;
    }

    /** @return array<string, array<int, mixed>> */
    public function rules(): array
    {
        $presence = $this->presence();

        return [
            'startsAt' => [$presence, 'string', 'regex:'.self::ISO, 'date'],
            'endsAt' => [$presence, 'string', 'regex:'.self::ISO, 'date'],
            'reasonId' => [$presence, 'string', 'size:26'],
            'comment' => ['nullable', 'string', 'max:2000'],
        ];
    }

    /** @return array<string, string> */
    public function messages(): array
    {
        return ['regex' => 'La date doit être au format ISO 8601 avec un décalage horaire (ex. 2026-12-15T10:00:00+01:00).'];
    }

    protected function presence(): string
    {
        return 'required';
    }
}
