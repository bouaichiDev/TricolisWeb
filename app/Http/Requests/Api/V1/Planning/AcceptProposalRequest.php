<?php

declare(strict_types=1);

namespace App\Http\Requests\Api\V1\Planning;

use Illuminate\Foundation\Http\FormRequest;

/** Accepter une proposition ; `confirm: true` exigé pour une tournée confirmée ou réservée. */
class AcceptProposalRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /** @return array<string, array<int, string>> */
    public function rules(): array
    {
        return [
            'confirm' => ['sometimes', 'boolean'],
        ];
    }
}
