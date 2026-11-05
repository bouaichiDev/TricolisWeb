<?php

declare(strict_types=1);

namespace App\Http\Resources\Api\V1\Customer\Stock;

use App\Modules\CustomerPortal\Services\Stock\StockQuantity;
use App\Modules\Stock\Models\StockMovement;
use App\Shared\Database\MorphMap;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Un mouvement d'un article du client (§16), en lecture seule.
 *
 * `movementType` est la valeur enregistrée par l'interne, sans traduction
 * inventée. `direction` se **déduit** des emplacements — seule une source :
 * sortie ; seule une destination : entrée ; les deux : transfert — comme le
 * fait l'écran interne. L'auteur interne n'est pas exposé.
 *
 * L'origine ne sort que si le client la connaît déjà : sa commande, sa demande. Une ligne de commande, une
 * réintégration, ou tout autre geste interne sont des identifiants qui ne le regardent pas.
 *
 * @mixin StockMovement
 */
class CustomerStockMovementResource extends JsonResource
{
    /** @var list<string> */
    public const array PUBLIC_SOURCES = [MorphMap::ORDER, MorphMap::STOCK_ADJUSTMENT_REQUEST];

    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        $source = in_array($this->source_entity_type, self::PUBLIC_SOURCES, true);

        return [
            'id' => $this->id,
            'stockItem' => ['id' => $this->stockItem?->id, 'articleCode' => $this->stockItem?->article_code, 'description' => $this->stockItem?->description],
            'movementType' => $this->movement_type,
            'direction' => match (true) {
                $this->source_location_id !== null && $this->destination_location_id !== null => 'transfer',
                $this->source_location_id !== null => 'exit',
                default => 'entry',
            },
            'quantity' => StockQuantity::of($this->quantity),
            'sourceLocation' => CustomerStockLocation::present($this->sourceLocation),
            'destinationLocation' => CustomerStockLocation::present($this->destinationLocation),
            'sourceEntityType' => $source ? $this->source_entity_type : null,
            'sourceEntityId' => $source ? $this->source_entity_id : null,
            'createdAt' => $this->created_at?->toIso8601String(),
        ];
    }
}
