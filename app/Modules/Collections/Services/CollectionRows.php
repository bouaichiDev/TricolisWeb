<?php

declare(strict_types=1);

namespace App\Modules\Collections\Services;

use App\Modules\Collections\Models\CollectionDeclaration;
use App\Modules\Collections\Models\OrderServiceCollection;
use Illuminate\Support\Collection;

/**
 * Les encaissements de services, tels que l'application les lit : chargés en une fois, deux requêtes quel que soit le nombre
 * de services. `validated` et `settled` ne disent que ce que le back-office a validé, jamais ce qu'un appareil a déclaré.
 */
final class CollectionRows
{
    /**
     * @param  list<string>  $orderServiceIds
     * @return Collection<string, array<string, mixed>> par service ; un service sans encaissement n'y figure pas
     */
    public static function of(array $orderServiceIds): Collection
    {
        if ($orderServiceIds === []) {
            return collect();
        }

        return OrderServiceCollection::with('declarations')->whereIn('order_service_id', $orderServiceIds)->get()
            ->mapWithKeys(static fn (OrderServiceCollection $collection): array => [$collection->order_service_id => self::row($collection)]);
    }

    /**
     * @return array<string, mixed>
     */
    public static function row(OrderServiceCollection $collection): array
    {
        $totals = CollectionTotals::of($collection);

        return [
            'id' => $collection->id, 'expected' => (float) $totals->expected, 'currency' => $collection->currency_code,
            'beneficiary' => $collection->beneficiary, 'reference' => $collection->reference,
            'declared' => (float) $totals->declared, 'validated' => (float) $totals->validated, 'remaining' => (float) $totals->remaining, 'settled' => $totals->settled,
            'declarations' => $collection->declarations->map(static fn (CollectionDeclaration $declaration): array => [
                'id' => $declaration->id, 'amount' => (float) $declaration->amount, 'method' => $declaration->method, 'status' => $declaration->status,
                'declaredAt' => ($declaration->declared_at_device ?? $declaration->declared_at)->toIso8601String(),
            ])->values()->all(),
        ];
    }
}
