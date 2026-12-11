<?php

declare(strict_types=1);

namespace App\Http\Requests\Api\V1\Resources;

use Illuminate\Contracts\Validation\Validator;
use Illuminate\Foundation\Http\FormRequest;

/** Modification d’un coût : le type de coût est figé, le refus se lit sur `costType`. */
class UpdateResourceCostRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /** @return array<string, array<int, mixed>> */
    public function rules(): array
    {
        return [
            'amount' => ['sometimes', 'required', 'numeric', 'min:0', 'max:99999999.9999'],
            'currencyCode' => ['sometimes', 'nullable', 'string', 'size:3'],
            'validFrom' => ['sometimes', 'nullable', 'date_format:Y-m-d'],
            'validTo' => ['sometimes', 'nullable', 'date_format:Y-m-d'],
        ];
    }

    public function after(): array
    {
        return [function (Validator $validator): void {
            if ($this->has('costType') || $this->has('cost_type')) {
                $validator->errors()->add('costType', 'Le type de coût ne peut pas être modifié.');
            }
        }];
    }
}
