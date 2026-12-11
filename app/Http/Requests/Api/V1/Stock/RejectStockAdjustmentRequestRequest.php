<?php

declare(strict_types=1);

namespace App\Http\Requests\Api\V1\Stock;

use Illuminate\Foundation\Http\FormRequest;

/**
 * Le motif est obligatoire : il reste interne, à l'audit et en note d'enquête. Le client ne lit
 * que `customerMessage`, facultatif et écrit pour lui.
 */
class RejectStockAdjustmentRequestRequest extends FormRequest
{
    /**
     * @return array<string, array<int, string>>
     */
    public function rules(): array
    {
        return [
            'reviewComment' => ['required', 'string', 'min:3', 'max:2000'],
            'customerMessage' => ['sometimes', 'nullable', 'string', 'max:1000'],
        ];
    }
}
