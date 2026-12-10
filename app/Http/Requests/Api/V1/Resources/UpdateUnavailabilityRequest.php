<?php

declare(strict_types=1);

namespace App\Http\Requests\Api\V1\Resources;

/** Modification partielle d'une indisponibilité. */
class UpdateUnavailabilityRequest extends StoreUnavailabilityRequest
{
    protected function presence(): string
    {
        return 'sometimes';
    }
}
