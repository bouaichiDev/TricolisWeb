<?php

declare(strict_types=1);

namespace App\Http\Requests\Api\V1\Packages;

use Illuminate\Foundation\Http\FormRequest;

/** Une note d'enquête. `version` : celle que l'écran a lue, périmée elle refuse (409). */
class AddPackageAnomalyNoteRequest extends FormRequest
{
    /**
     * @return array<string, list<string>>
     */
    public function rules(): array
    {
        return ['note' => ['required', 'string', 'max:2000'], 'version' => ['sometimes', 'integer', 'min:1']];
    }
}
