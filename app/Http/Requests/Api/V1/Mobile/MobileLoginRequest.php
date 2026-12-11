<?php

declare(strict_types=1);

namespace App\Http\Requests\Api\V1\Mobile;

use Illuminate\Foundation\Http\FormRequest;

/** Connexion de l'application : identifiants et appareil. */
class MobileLoginRequest extends FormRequest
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
        return [
            'email' => ['required', 'string', 'email', 'max:255'],
            'password' => ['required', 'string', 'max:255'],
            'organizationId' => ['nullable', 'string', 'ulid'],
            'deviceUid' => ['required', 'string', 'min:8', 'max:64'],
            'deviceName' => ['required', 'string', 'max:120'],
            'platform' => ['required', 'string', 'in:android,ios'],
            'appVersion' => ['nullable', 'string', 'max:32'],
        ];
    }
}
