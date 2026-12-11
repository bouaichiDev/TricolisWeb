<?php

declare(strict_types=1);

namespace App\Http\Requests\Api\V1\Receptions;

use Illuminate\Foundation\Http\FormRequest;

/**
 * Une photo de constat : `image` + `mimes` lisent le contenu (ni SVG ni faux
 * PNG), comme les preuves de livraison du portail fournisseur.
 */
class ReceptionPhotoRequest extends FormRequest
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
        return ['photo' => ['required', 'file', 'image', 'mimes:png,jpg,jpeg,webp', 'max:10240', 'dimensions:max_width=6000,max_height=6000']];
    }
}
