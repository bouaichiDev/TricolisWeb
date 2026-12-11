<?php

declare(strict_types=1);

namespace App\Http\Requests\Api\V1\Resources;

use App\Shared\Organizations\CurrentOrganizationContext;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/** Pose d’une capacité : l’unité doit appartenir à l’organisation active. */
class StoreResourceCapacityRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /** @return array<string, array<int, mixed>> */
    public function rules(): array
    {
        $organizationId = app(CurrentOrganizationContext::class)->getOrganizationId();

        return [
            'unitId' => ['required', 'string', Rule::exists('measurement_units', 'id')->where('organization_id', $organizationId)],
            'value' => ['required', 'numeric', 'min:0', 'max:9999999999'],
            'level' => ['nullable', 'integer', 'min:0', 'max:255'],
            'validFrom' => ['nullable', 'date_format:Y-m-d'],
            'validTo' => ['nullable', 'date_format:Y-m-d'],
        ];
    }
}
