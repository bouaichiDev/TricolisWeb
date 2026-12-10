<?php

declare(strict_types=1);

namespace App\Modules\Resources\Enums;

/** Grandeur qu'une unité de mesure exprime. */
enum UnitDimension: string
{
    case Weight = 'weight';
    case Volume = 'volume';
    case Length = 'length';
    case Count = 'count';
    case Time = 'time';
}
