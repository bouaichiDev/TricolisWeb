<?php

declare(strict_types=1);

namespace App\Http\Requests\Api\V1\Resources;

use App\Modules\Resources\Enums\QualificationKind;
use App\Modules\Resources\Enums\QualificationTarget;
use App\Shared\Organizations\CurrentOrganizationContext;
use Illuminate\Contracts\Validation\Validator;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/** Création d'une aptitude : code unique dans l'organisation, nature cohérente avec la cible. */
class StoreQualificationRequest extends FormRequest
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
            'code' => ['required', 'string', 'max:64', 'regex:/^[a-z0-9_]+$/',
                Rule::unique('qualifications', 'code')->where('organization_id', $organizationId)],
            'name' => ['required', 'string', 'max:255'],
            'kind' => ['required', Rule::enum(QualificationKind::class)],
            'target' => ['required', Rule::enum(QualificationTarget::class)],
            'maxLevel' => ['nullable', 'integer', 'min:1', 'max:255'],
            'valueUnitId' => ['nullable', 'string', Rule::exists('measurement_units', 'id')->where('organization_id', $organizationId)],
            'status' => ['sometimes', 'in:active,inactive'],
        ];
    }

    /** Une compétence vise une personne, un équipement un moyen de transport. */
    public function after(): array
    {
        return [function (Validator $validator): void {
            $kind = QualificationKind::tryFrom((string) $this->input('kind'));
            $target = QualificationTarget::tryFrom((string) $this->input('target'));

            if ($kind !== null && $target !== null && $kind->expectedTarget() !== $target) {
                $validator->errors()->add('target', 'Une compétence vise une personne et un équipement un moyen de transport.');
            }
        }];
    }
}
