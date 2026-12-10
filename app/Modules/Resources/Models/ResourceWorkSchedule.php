<?php

declare(strict_types=1);

namespace App\Modules\Resources\Models;

use App\Shared\Database\Concerns\HasUlid;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;

/** Plage horaire hebdomadaire d'une ressource (heures murales, fuseau de l'organisation). */
#[Fillable(['organization_id', 'resource_type', 'resource_id', 'weekday', 'starts_at', 'ends_at', 'valid_from', 'valid_to'])]
class ResourceWorkSchedule extends Model
{
    use HasUlid;

    public $timestamps = false;

    protected $table = 'resource_work_schedules';

    protected $keyType = 'string';

    public $incrementing = false;

    /** @return array<string, string> */
    protected function casts(): array
    {
        return [
            'weekday' => 'integer',
            'valid_from' => 'date',
            'valid_to' => 'date',
        ];
    }

    /** Heure de début au format `HH:MM`. */
    public function startsAtHm(): string
    {
        return substr((string) $this->starts_at, 0, 5);
    }

    /** Heure de fin au format `HH:MM`. */
    public function endsAtHm(): string
    {
        return substr((string) $this->ends_at, 0, 5);
    }

    /** @param  Builder<$this>  $query */
    public function scopeInOrganization(Builder $query, string $organizationId): void
    {
        $query->where('organization_id', $organizationId);
    }
}
