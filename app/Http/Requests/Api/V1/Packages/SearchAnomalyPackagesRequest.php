<?php

declare(strict_types=1);

namespace App\Http\Requests\Api\V1\Packages;

use Illuminate\Foundation\Http\FormRequest;

/** Chercher le colis à signaler : par code-barres, référence ou numéro de commande. */
class SearchAnomalyPackagesRequest extends FormRequest
{
    /**
     * @return array<string, list<string>>
     */
    public function rules(): array
    {
        return ['search' => ['required', 'string', 'min:2', 'max:128']];
    }
}
