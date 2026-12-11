<?php

declare(strict_types=1);

namespace App\Modules\Receptions\Models;

use App\Modules\Agencies\Models\Depot;
use App\Modules\Customers\Models\Customer;
use App\Shared\Database\Concerns\HasUlid;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Str;

/**
 * Une réception de colis attendue dans un dépôt, créée par l'import.
 *
 * Le dépôt la constate colis par colis puis la clôture ; il ne la crée jamais.
 * Clôturer n'est pas entrer en stock.
 */
#[Fillable([
    'organization_id',
    'customer_id',
    'depot_id',
    'external_number',
    'status',
    'expected_at',
    'closed_at',
    'closed_by',
    'version',
])]
class Reception extends Model
{
    use HasFactory;
    use HasUlid;

    protected $keyType = 'string';

    public $incrementing = false;

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'expected_at' => 'datetime',
            'closed_at' => 'datetime',
            'version' => 'integer',
        ];
    }

    /** `IKEA-45879` : le code client en tête, pour l'affichage seulement. */
    public function displayNumber(): string
    {
        $code = $this->relationLoaded('customer') ? $this->customer?->code : Customer::whereKey($this->customer_id)->value('code');

        return Str::upper((string) $code).'-'.$this->external_number;
    }

    /**
     * @return BelongsTo<Customer, $this>
     */
    public function customer(): BelongsTo
    {
        return $this->belongsTo(Customer::class, 'customer_id');
    }

    /**
     * @return BelongsTo<Depot, $this>
     */
    public function depot(): BelongsTo
    {
        return $this->belongsTo(Depot::class, 'depot_id');
    }

    /**
     * @return HasMany<ReceptionPackage, $this>
     */
    public function packages(): HasMany
    {
        return $this->hasMany(ReceptionPackage::class, 'reception_id');
    }
}
