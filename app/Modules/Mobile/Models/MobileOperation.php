<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Models;

use App\Shared\Database\Concerns\HasUlid;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;

/**
 * Une opération reçue d'un appareil et sa réponse, gardée pour le rejeu.
 */
#[Fillable([
    'operation_id',
    'device_id',
    'user_id',
    'organization_id',
    'type',
    'target_type',
    'target_id',
    'occurred_at_device',
    'received_at',
    'result',
    'response',
    'entity_version',
])]
class MobileOperation extends Model
{
    use HasUlid;

    protected $keyType = 'string';

    public $incrementing = false;

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'occurred_at_device' => 'datetime',
            'received_at' => 'datetime',
            'response' => 'array',
            'entity_version' => 'integer',
        ];
    }
}
