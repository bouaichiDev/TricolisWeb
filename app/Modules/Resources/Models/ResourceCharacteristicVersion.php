<?php

declare(strict_types=1);

namespace App\Modules\Resources\Models;

use App\Shared\Database\Concerns\HasUlid;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;

/**
 * Version datée des caractéristiques fixes d’une ressource.
 *
 * `valid_from` reste une chaîne UTC `Y-m-d H:i:s.u` : un cast `datetime`
 * l’écrirait à la seconde et perdrait l’ordre de deux versions rapprochées.
 */
#[Fillable(['organization_id', 'resource_type', 'resource_id', 'valid_from', 'characteristics', 'created_by', 'created_at'])]
class ResourceCharacteristicVersion extends Model
{
    use HasUlid;

    public $timestamps = false;

    protected $table = 'resource_characteristic_versions';

    protected $keyType = 'string';

    public $incrementing = false;

    /** @return array<string, string> */
    protected function casts(): array
    {
        return [
            'characteristics' => 'array',
            'created_at' => 'datetime',
        ];
    }
}
