<?php

declare(strict_types=1);

namespace App\Http\Resources\Api\V1\Agencies;

use App\Modules\Agencies\Models\Depot;

/**
 * Forme compacte d'un dépôt de rattachement : `{id, code, name}`.
 */
final class HomeDepot
{
    /**
     * @return array{id: string, code: string, name: string}|null
     */
    public static function payload(?Depot $depot): ?array
    {
        return $depot === null ? null : ['id' => $depot->id, 'code' => $depot->code, 'name' => $depot->name];
    }
}
