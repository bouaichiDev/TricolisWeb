<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync;

use App\Modules\Stock\Models\StockLocation;
use Illuminate\Validation\ValidationException;

/**
 * Un emplacement d'un dépôt où l'on peut ranger
 * (`mobile.depot.storable_location_statuses`), par identifiant, sinon par
 * code-barres, sinon par code — un code-barres scanné l'emporte sur le code
 * d'un autre emplacement. Un emplacement d'un autre dépôt n'existe pas.
 */
final class DepotLocations
{
    public static function storable(string $depotId, ?string $locationId, ?string $code): StockLocation
    {
        $code = trim((string) $code);
        $open = static fn () => StockLocation::where('depot_id', $depotId)->whereIn('status', (array) config('mobile.depot.storable_location_statuses'));

        $found = $locationId !== null
            ? $open()->whereKey($locationId)->first()
            : ($open()->where('barcode', $code)->first() ?? $open()->where('location_code', $code)->first());

        return $found ?? throw ValidationException::withMessages(['location' => ['Emplacement inconnu ou fermé dans ce dépôt.']]);
    }
}
