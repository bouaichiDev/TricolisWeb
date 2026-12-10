<?php

declare(strict_types=1);

namespace App\Http\Requests\Api\V1\Resources;

use App\Modules\Resources\Enums\CostType;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/** Pose d’un coût : type, montant positif ou nul, devise facultative (celle de l’organisation). */
class StoreResourceCostRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /** @return array<string, array<int, mixed>> */
    public function rules(): array
    {
        return [
            'costType' => ['required', Rule::enum(CostType::class)],
            'amount' => ['required', 'numeric', 'min:0', 'max:99999999.9999'],
            'currencyCode' => ['nullable', 'string', 'size:3'],
            'validFrom' => ['nullable', 'date_format:Y-m-d'],
            'validTo' => ['nullable', 'date_format:Y-m-d'],
        ];
    }
}
