<?php

declare(strict_types=1);

namespace App\Http\Requests\Api\V1\Resources;

use App\Modules\Resources\Enums\UnitDimension;
use App\Shared\Organizations\CurrentOrganizationContext;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/** Création d’une unité de mesure : le code est unique dans l’organisation. */
class StoreMeasurementUnitRequest extends FormRequest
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
            'code' => ['required', 'string', 'max:32', 'regex:/^[a-z0-9_]+$/',
                Rule::unique('measurement_units', 'code')->where('organization_id', $organizationId)],
            'name' => ['required', 'string', 'max:255'],
            'symbol' => ['required', 'string', 'max:16'],
            'dimension' => ['required', Rule::enum(UnitDimension::class)],
            'status' => ['sometimes', 'in:active,inactive'],
        ];
    }
}
