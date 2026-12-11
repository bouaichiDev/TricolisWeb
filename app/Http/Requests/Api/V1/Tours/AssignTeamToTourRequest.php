<?php

declare(strict_types=1);

namespace App\Http\Requests\Api\V1\Tours;

use Illuminate\Foundation\Http\FormRequest;

/**
 * Affectation d'une équipe : seul l'identifiant est attendu.
 */
class AssignTeamToTourRequest extends FormRequest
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
        return ['teamId' => ['required', 'ulid']];
    }
}
