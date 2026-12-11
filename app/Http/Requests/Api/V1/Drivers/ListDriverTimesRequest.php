<?php

declare(strict_types=1);

namespace App\Http\Requests\Api\V1\Drivers;

use App\Http\Requests\Api\V1\Drivers\Concerns\BoundsActivityPeriod;
use App\Modules\Drivers\Support\ActivityTypes;
use App\Shared\Http\Requests\ListRequest;
use Illuminate\Validation\Rule;

/**
 * Les temps des chauffeurs de toute l'organisation : une période bornée, toujours
 * (`BoundsActivityPeriod`), et les filtres de l'écran. `organizationId` n'est pas
 * accepté : la liste reste à l'organisation active.
 */
class ListDriverTimesRequest extends ListRequest
{
    use BoundsActivityPeriod;

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return array_merge(parent::rules(), $this->periodRules(), [
            'driverId' => ['sometimes', 'ulid'],
            'providerId' => ['sometimes', 'ulid'],
            'tourId' => ['sometimes', 'ulid'],
            'type' => ['sometimes', 'string', Rule::in(ActivityTypes::codes())],
            'anomaly' => ['sometimes', 'boolean'],
        ]);
    }
}
