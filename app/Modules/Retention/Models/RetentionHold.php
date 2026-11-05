<?php

declare(strict_types=1);

namespace App\Modules\Retention\Models;

use App\Shared\Database\Concerns\HasUlid;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;

/**
 * Un gel de rétention sur une entité, posé et levé par `tricolis:retention-hold`.
 */
#[Fillable(['organization_id', 'entity_type', 'entity_id', 'reason', 'placed_by', 'released_at', 'released_by', 'release_reason'])]
class RetentionHold extends Model
{
    use HasUlid;

    protected $keyType = 'string';

    public $incrementing = false;

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return ['released_at' => 'datetime'];
    }
}
