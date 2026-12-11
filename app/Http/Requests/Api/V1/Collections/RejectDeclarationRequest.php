<?php

declare(strict_types=1);

namespace App\Http\Requests\Api\V1\Collections;

use Illuminate\Foundation\Http\FormRequest;

/** Le motif d'un refus est obligatoire : il est servi au chauffeur avec la déclaration, et reste à l'audit. */
class RejectDeclarationRequest extends FormRequest
{
    /**
     * @return array<string, array<int, string>>
     */
    public function rules(): array
    {
        return ['reason' => ['required', 'string', 'min:3', 'max:500']];
    }
}
