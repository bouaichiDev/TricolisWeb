<?php

declare(strict_types=1);

namespace App\Modules\Resources\Support;

use App\Modules\Organizations\Models\Organization;
use Illuminate\Validation\ValidationException;

/** Les coûts se saisissent dans la devise de l’organisation, et dans aucune autre. */
final class CostCurrency
{
    /** Devise à enregistrer : celle de l’organisation, ou 422 sur `currencyCode` si une autre est demandée. */
    public static function resolve(string $organizationId, ?string $requested): string
    {
        $currency = (string) Organization::query()->whereKey($organizationId)->value('currency_code');

        if ($requested !== null && strtoupper($requested) !== strtoupper($currency)) {
            throw ValidationException::withMessages([
                'currencyCode' => ["Les coûts se saisissent en {$currency}."],
            ]);
        }

        return $currency;
    }
}
