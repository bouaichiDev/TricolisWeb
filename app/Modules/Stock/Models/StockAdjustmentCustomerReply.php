<?php

declare(strict_types=1);

namespace App\Modules\Stock\Models;

use App\Shared\Database\Concerns\HasUlid;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;

/**
 * Le texte écrit pour le client sur une demande de correction : le seul qui sorte au portail. Le commentaire
 * du valideur, lui, reste interne.
 */
#[Fillable(['stock_adjustment_request_id', 'message', 'created_by', 'created_at'])]
class StockAdjustmentCustomerReply extends Model
{
    use HasUlid;

    public $timestamps = false;

    protected $table = 'stock_adjustment_customer_replies';

    protected $keyType = 'string';

    public $incrementing = false;

    /**
     * Le message décidé avec la demande, dans sa transaction. Vide : rien, le client lit le seul statut.
     */
    public static function record(StockAdjustmentRequest $request, ?string $message, ?string $userId, string $now): void
    {
        $message = trim((string) $message);
        if ($message !== '') {
            self::create(['stock_adjustment_request_id' => $request->id, 'message' => $message, 'created_by' => $userId, 'created_at' => $now]);
        }
    }

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return ['created_at' => 'datetime'];
    }
}
