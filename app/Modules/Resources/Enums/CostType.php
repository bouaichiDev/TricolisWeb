<?php

declare(strict_types=1);

namespace App\Modules\Resources\Enums;

/** Façons de facturer une ressource : au jour, à la tournée, au km, à l’heure ou à l’arrêt. */
enum CostType: string
{
    case PerDay = 'per_day';
    case PerTour = 'per_tour';
    case PerKm = 'per_km';
    case PerHour = 'per_hour';
    case PerStop = 'per_stop';
}
