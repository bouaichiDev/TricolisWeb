<?php

declare(strict_types=1);

namespace App\Modules\Drivers\Models;

use App\Shared\Database\Concerns\HasUlid;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * Équipe d'une organisation : un responsable éventuel et des aides.
 */
#[Fillable(['organization_id', 'code', 'name', 'status'])]
class Team extends Model
{
    use HasFactory;
    use HasUlid;

    public $timestamps = false;

    protected $table = 'teams';

    protected $keyType = 'string';

    public $incrementing = false;

    /**
     * @return HasMany<TeamMember, $this>
     */
    public function members(): HasMany
    {
        return $this->hasMany(TeamMember::class, 'team_id');
    }

    /**
     * @param  Builder<$this>  $query
     */
    public function scopeInOrganization(Builder $query, string $organizationId): void
    {
        $query->where('organization_id', $organizationId);
    }
}
