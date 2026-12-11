<?php

declare(strict_types=1);

namespace App\Http\Requests\Api\V1\Resources;

use App\Modules\Resources\Support\WorkSlots;
use Closure;
use Illuminate\Foundation\Http\FormRequest;

/** Horaire hebdomadaire d'une ressource : toute erreur de plage est rapportée sur `slots`. */
class SyncWorkScheduleRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /** @return array<string, array<int, mixed>> */
    public function rules(): array
    {
        return [
            'validFrom' => ['nullable', 'date_format:Y-m-d'],
            'validTo' => ['nullable', 'date_format:Y-m-d'],
            'slots' => ['present', 'array', function (string $attribute, mixed $value, Closure $fail): void {
                $error = WorkSlots::firstError($value);
                if ($error !== null) {
                    $fail($error);
                }
            }],
        ];
    }
}
