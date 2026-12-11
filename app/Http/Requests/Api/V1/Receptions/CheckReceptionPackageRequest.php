<?php

declare(strict_types=1);

namespace App\Http\Requests\Api\V1\Receptions;

use App\Modules\Receptions\Support\DamageCauses;
use App\Modules\Receptions\Support\RefusalCauses;
use Illuminate\Foundation\Http\FormRequest;

/**
 * Le constat d'un colis, par code-barres scanné ou par lien. Présence et état
 * sont validés ici en forme ; leur cohérence l'est par l'Action. La cause codée d'un
 * dommage est facultative ici (l'écran ne la propose pas encore), connue si elle est donnée.
 */
class CheckReceptionPackageRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /**
     * @return array<string, array<int, mixed>>
     */
    public function rules(): array
    {
        return [
            'packageBarcode' => ['required_without:receptionPackageId', 'nullable', 'string', 'max:128'],
            'receptionPackageId' => ['required_without:packageBarcode', 'nullable', 'string', 'ulid'],
            'presence' => ['required', 'string', 'in:received,missing'],
            'condition' => ['nullable', 'string', 'in:unknown,intact,damaged,refused'],
            'comment' => ['nullable', 'string', 'max:500'],
            'expectedVersion' => ['nullable', 'integer', 'min:1'],
            'causeCode' => $this->input('condition') === 'refused' ? RefusalCauses::rules() : DamageCauses::rules(requiredWhenDamaged: false),
        ];
    }
}
