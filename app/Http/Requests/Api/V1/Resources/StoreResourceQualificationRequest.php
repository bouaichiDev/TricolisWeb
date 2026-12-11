<?php

declare(strict_types=1);

namespace App\Http\Requests\Api\V1\Resources;

use App\Shared\Organizations\CurrentOrganizationContext;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/** Attribution d'une aptitude : elle doit appartenir à l'organisation active. */
class StoreResourceQualificationRequest extends FormRequest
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
            'qualificationId' => ['required', 'string', Rule::exists('qualifications', 'id')->where('organization_id', $organizationId)],
            'level' => ['nullable', 'integer', 'min:0', 'max:255'],
            'value' => ['nullable', 'numeric', 'min:0', 'max:999999999'],
            'validFrom' => ['nullable', 'date_format:Y-m-d'],
            'validTo' => ['nullable', 'date_format:Y-m-d'],
        ];
    }
}
