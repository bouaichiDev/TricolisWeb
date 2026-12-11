<?php

declare(strict_types=1);

namespace App\Modules\Resources\Support;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Validation\ValidationException;

/**
 * Garde-fou des lignes datées (`valid_from` / `valid_to`) d’un même élément :
 * deux périodes ne peuvent pas se chevaucher. Le contrôle se fait en SQL.
 */
final class DatedRows
{
    /**
     * @param  Builder<Model>  $sameElement  déjà limité à la ressource et à l’élément
     */
    public static function assertNoOverlap(Builder $sameElement, ValidityPeriod $period, ?string $ignoreId, string $field): void
    {
        $query = $sameElement->clone();
        $table = $query->getModel()->getTable();

        if ($ignoreId !== null) {
            $query->whereKeyNot($ignoreId);
        }
        // Une ligne existante commence au plus tard à la fin de la période…
        if ($period->to !== null) {
            $query->where(fn (Builder $q) => $q->whereNull("{$table}.valid_from")
                ->orWhere("{$table}.valid_from", '<=', $period->to->toDateString()));
        }
        // … et se termine au plus tôt au début de la période.
        if ($period->from !== null) {
            $query->where(fn (Builder $q) => $q->whereNull("{$table}.valid_to")
                ->orWhere("{$table}.valid_to", '>=', $period->from->toDateString()));
        }

        if ($query->exists()) {
            throw ValidationException::withMessages([
                $field => ['Une autre période de validité couvre déjà ces dates.'],
            ]);
        }
    }
}
