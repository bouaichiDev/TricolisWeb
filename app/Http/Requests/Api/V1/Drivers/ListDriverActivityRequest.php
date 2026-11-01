<?php

declare(strict_types=1);

namespace App\Http\Requests\Api\V1\Drivers;

use App\Http\Requests\Api\V1\Drivers\Concerns\BoundsActivityPeriod;
use Illuminate\Foundation\Http\FormRequest;

/** La période des temps d'un chauffeur (`BoundsActivityPeriod`). */
class ListDriverActivityRequest extends FormRequest
{
    use BoundsActivityPeriod;

    public function authorize(): bool
    {
        return true;
    }

    /**
     * @return array<string, array<int, mixed>>
     */
    public function rules(): array
    {
        return $this->periodRules();
    }
}
