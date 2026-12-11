<?php

declare(strict_types=1);

namespace App\Modules\Tours\Services;

use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Les articles d'une prestation : les lignes de commande allouées aux colis du
 * service (`OrderServicePackage` → `PackageOrderLine`), avec la quantité
 * allouée — la granularité réelle, jamais toute la commande.
 */
final class ServiceArticles
{
    /**
     * @param  list<string>  $orderServiceIds
     * @return Collection<string, list<array{orderLineId: string, name: string|null, articleCode: string|null, quantity: int|float}>>
     */
    public static function of(array $orderServiceIds): Collection
    {
        return DB::table('order_service_packages as line')
            ->join('package_order_lines as allocation', 'allocation.package_id', '=', 'line.package_id')
            ->join('order_lines as article', 'article.id', '=', 'allocation.order_line_id')
            ->whereIn('line.order_service_id', $orderServiceIds)
            ->groupBy('line.order_service_id', 'article.id', 'article.name', 'article.article_code')
            ->orderBy('article.name')
            ->get(['line.order_service_id', 'article.id', 'article.name', 'article.article_code', DB::raw('SUM(allocation.quantity) as quantity')])
            ->groupBy('order_service_id')
            ->map(static fn (Collection $rows): array => $rows->map(static fn (object $row): array => [
                'orderLineId' => $row->id, 'name' => $row->name, 'articleCode' => $row->article_code,
                'quantity' => floor((float) $row->quantity) === (float) $row->quantity ? (int) $row->quantity : (float) $row->quantity,
            ])->values()->all());
    }
}
