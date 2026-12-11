<?php

declare(strict_types=1);

namespace App\Http\Requests\Api\V1\Depots;

use Illuminate\Foundation\Http\FormRequest;

/** Rattacher un membre de l'organisation à un dépôt. */
class StoreDepotUserRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /**
     * @return array<string, array<int, string>>
     */
    public function rules(): array
    {
        return ['organizationUserId' => ['required', 'string', 'ulid']];
    }
}
