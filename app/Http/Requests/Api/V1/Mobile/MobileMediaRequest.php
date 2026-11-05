<?php

declare(strict_types=1);

namespace App\Http\Requests\Api\V1\Mobile;

use Illuminate\Foundation\Http\FormRequest;

/**
 * Un média mobile : une image (contenu lu, ni SVG, ni PDF, ni faux PNG : l'application
 * n'envoie que des photos et des signatures), 10 Mo au plus, avec son empreinte et
 * l'opération qui le citera.
 */
class MobileMediaRequest extends FormRequest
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
            'file' => ['required', 'file', 'mimes:png,jpg,jpeg,webp', 'max:'.config('mobile.sync.max_media_kilobytes', 10240)],
            'sha256' => ['required', 'string', 'size:64', 'regex:/^[a-fA-F0-9]{64}$/'],
            'operationId' => ['required', 'uuid'],
        ];
    }
}
