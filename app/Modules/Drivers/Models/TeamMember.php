<?php

declare(strict_types=1);

namespace App\Modules\Drivers\Models;

use App\Modules\Drivers\Enums\TeamRole;
use App\Shared\Database\Concerns\HasUlid;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Appartenance d'une personne (chauffeur ou aide) à une équipe.
 */
#[Fillable(['team_id', 'driver_id', 'role'])]
class TeamMember extends Model
{
    use HasUlid;

    public $timestamps = false;

    protected $table = 'team_members';

    protected $keyType = 'string';

    public $incrementing = false;

    protected function casts(): array
    {
        return ['role' => TeamRole::class];
    }

    /**
     * @return BelongsTo<Team, $this>
     */
    public function team(): BelongsTo
    {
        return $this->belongsTo(Team::class, 'team_id');
    }

    /**
     * @return BelongsTo<Driver, $this>
     */
    public function driver(): BelongsTo
    {
        return $this->belongsTo(Driver::class, 'driver_id');
    }
}
