<?php

declare(strict_types=1);

namespace App\Http\Requests\Api\V1\Drivers;

use Carbon\CarbonImmutable;
use Illuminate\Contracts\Validation\Validator;
use Illuminate\Foundation\Http\FormRequest;

/**
 * La période des temps d'un chauffeur : deux dates `Y-m-d` (jours de
 * l'organisation), dans l'ordre, au plus `MAX_DAYS` jours — refusée en 422
 * plutôt que rognée en silence.
 */
class ListDriverActivityRequest extends FormRequest
{
    public const int MAX_DAYS = 31;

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
            'from' => ['required', 'date_format:Y-m-d'],
            'to' => ['required', 'date_format:Y-m-d', 'after_or_equal:from'],
        ];
    }

    public function withValidator(Validator $validator): void
    {
        $validator->after(function (Validator $validator): void {
            if ($validator->errors()->hasAny(['from', 'to'])) {
                return;
            }
            $days = CarbonImmutable::parse((string) $this->query('from'))->diffInDays(CarbonImmutable::parse((string) $this->query('to'))) + 1;
            if ($days > self::MAX_DAYS) {
                $validator->errors()->add('to', 'La période ne peut pas dépasser '.self::MAX_DAYS.' jours.');
            }
        });
    }
}
