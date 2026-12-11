<?php

declare(strict_types=1);

namespace App\Modules\Tours\Models;

use App\Modules\Orders\Models\OrderLine;
use App\Shared\Database\Concerns\HasUlid;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Le résultat d'une prestation pour un article (ligne de commande) : réalisé, non réalisé, manquant, abîmé, motif. */
#[Fillable(['service_execution_id', 'order_line_id', 'quantity_done', 'quantity_not_done', 'quantity_missing', 'quantity_damaged', 'reason'])]
class ServiceExecutionItem extends Model
{
    use HasUlid;

    protected $table = 'service_execution_items';

    protected $keyType = 'string';

    public $incrementing = false;

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return ['quantity_done' => 'decimal:3', 'quantity_not_done' => 'decimal:3', 'quantity_missing' => 'decimal:3', 'quantity_damaged' => 'decimal:3'];
    }

    /**
     * @return BelongsTo<OrderLine, $this>
     */
    public function orderLine(): BelongsTo
    {
        return $this->belongsTo(OrderLine::class, 'order_line_id');
    }
}
