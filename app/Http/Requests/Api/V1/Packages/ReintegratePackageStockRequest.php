<?php

declare(strict_types=1);

namespace App\Http\Requests\Api\V1\Packages;

use Illuminate\Foundation\Http\FormRequest;

/**
 * Réintégrer au stock : un motif et un emplacement, toujours. La politique et l'état se vérifient dans le contrôleur et l'action.
 */
class ReintegratePackageStockRequest extends FormRequest
{
    /**
     * @return array<string, list<string>>
     */
    public function rules(): array
    {
        return [
            'reason' => ['required', 'string', 'max:2000'],
            'stockLocationId' => ['required', 'ulid'],
            'version' => ['sometimes', 'integer', 'min:1'],
        ];
    }
}
