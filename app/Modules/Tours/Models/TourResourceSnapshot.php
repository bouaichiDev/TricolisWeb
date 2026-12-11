<?php

declare(strict_types=1);

namespace App\Modules\Tours\Models;

use App\Modules\Resources\DTOs\ResourceSnapshot;
use App\Shared\Database\Concerns\HasUlid;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;

/**
 * Une ressource d’une tournée telle qu’elle était au premier départ
 * (`CaptureTourResources`). Écrite une fois, jamais modifiée.
 */
#[Fillable(['organization_id', 'tour_id', 'resource_type', 'resource_id', 'role', 'snapshot', 'captured_at'])]
class TourResourceSnapshot extends Model
{
    use HasUlid;

    public const string ROLE_DRIVER = 'driver';

    public const string ROLE_CREW = 'crew';

    public const string ROLE_VEHICLE = 'vehicle';

    public const string ROLE_TRAILER = 'trailer';

    public const string ROLE_HANDLING_EQUIPMENT = 'handling_equipment';

    /** Ordre de rendu des rôles : chauffeur, équipiers, véhicule, remorques, engins. */
    public const array ROLES = [self::ROLE_DRIVER, self::ROLE_CREW, self::ROLE_VEHICLE, self::ROLE_TRAILER, self::ROLE_HANDLING_EQUIPMENT];

    public $timestamps = false;

    protected $table = 'tour_resource_snapshots';

    protected $keyType = 'string';

    public $incrementing = false;

    /** @return array<string, string> */
    protected function casts(): array
    {
        return [
            'snapshot' => 'array',
            'captured_at' => 'immutable_datetime',
        ];
    }

    /** Clé « type|id », celle de la map polymorphe. */
    public function resourceKey(): string
    {
        return "{$this->resource_type}|{$this->resource_id}";
    }

    public function toSnapshot(): ResourceSnapshot
    {
        return ResourceSnapshot::fromArray((array) $this->snapshot);
    }
}
