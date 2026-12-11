<?php

declare(strict_types=1);

namespace App\Modules\Resources\Models;

use App\Modules\Orders\Models\Service;
use App\Shared\Database\Concerns\HasUlid;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Exigence d'une prestation : une aptitude que la tournée doit réunir, avec
 * un niveau ou une valeur minimale facultatifs.
 */
#[Fillable(['organization_id', 'service_id', 'qualification_id', 'min_level', 'min_value'])]
class ServiceRequirement extends Model
{
    use HasUlid;

    public $timestamps = false;

    protected $table = 'service_requirements';

    protected $keyType = 'string';

    public $incrementing = false;

    /** @return array<string, string> */
    protected function casts(): array
    {
        return [
            'min_level' => 'integer',
            'min_value' => 'decimal:3',
        ];
    }

    /** @return BelongsTo<Service, $this> */
    public function service(): BelongsTo
    {
        return $this->belongsTo(Service::class, 'service_id');
    }

    /** @return BelongsTo<Qualification, $this> */
    public function qualification(): BelongsTo
    {
        return $this->belongsTo(Qualification::class, 'qualification_id');
    }
}
