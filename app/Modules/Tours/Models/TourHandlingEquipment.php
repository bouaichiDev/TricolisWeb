<?php

declare(strict_types=1);

namespace App\Modules\Tours\Models;

use App\Shared\Database\Concerns\HasUlid;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;

/** Engin de manutention embarqué sur une tournée. */
#[Fillable(['tour_id', 'handling_equipment_id'])]
class TourHandlingEquipment extends Model
{
    use HasUlid;

    public $timestamps = false;

    protected $table = 'tour_handling_equipment';

    protected $keyType = 'string';

    public $incrementing = false;
}
