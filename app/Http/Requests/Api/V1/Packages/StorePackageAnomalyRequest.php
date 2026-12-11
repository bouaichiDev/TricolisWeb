<?php

declare(strict_types=1);

namespace App\Http\Requests\Api\V1\Packages;

use App\Modules\PackageAnomalies\Support\AnomalyCodes;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/** Ouvrir une anomalie à la main : un colis, un type (« réapparu » : un colis régularisé, le contrôleur le vérifie), toujours un motif. */
class StorePackageAnomalyRequest extends FormRequest
{
    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            'packageId' => ['required', 'ulid'],
            'type' => ['required', 'string', Rule::in([...AnomalyCodes::manualTypes(), AnomalyCodes::reappeared()])],
            'reason' => ['required', 'string', 'max:2000'],
        ];
    }
}
