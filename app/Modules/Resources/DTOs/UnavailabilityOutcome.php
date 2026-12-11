<?php

declare(strict_types=1);

namespace App\Modules\Resources\DTOs;

use App\Modules\Resources\Models\ResourceUnavailability;

/** Indisponibilité enregistrée et tournées qu'elle touche (acceptée malgré elles). */
final readonly class UnavailabilityOutcome
{
    /** @param  list<array{tourId: string, tourNumber: string}>  $affectedTours */
    public function __construct(public ResourceUnavailability $unavailability, public array $affectedTours) {}
}
