<?php

declare(strict_types=1);

namespace App\Http\Requests\Api\V1\Packages;

use Illuminate\Foundation\Http\FormRequest;

/** La décision de régulariser : le motif est obligatoire, c'est lui qui reste. */
class RegularizePackageAnomalyRequest extends FormRequest
{
    /**
     * @return array<string, list<string>>
     */
    public function rules(): array
    {
        return ['reason' => ['required', 'string', 'max:2000'], 'version' => ['sometimes', 'integer', 'min:1']];
    }
}
