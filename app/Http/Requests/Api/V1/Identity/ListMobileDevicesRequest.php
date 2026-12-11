<?php

declare(strict_types=1);

namespace App\Http\Requests\Api\V1\Identity;

use App\Shared\Http\Requests\ListRequest;

class ListMobileDevicesRequest extends ListRequest
{
    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            ...parent::rules(),
            'userId' => ['sometimes', 'nullable', 'string', 'ulid'],
            'status' => ['sometimes', 'nullable', 'in:active,revoked'],
        ];
    }
}
