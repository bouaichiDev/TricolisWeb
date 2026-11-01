<?php

declare(strict_types=1);

namespace App\Modules\PackageAnomalies\Services;

use App\Modules\PackageAnomalies\Models\PackageAnomaly;
use App\Modules\Stock\Models\StockLocation;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Validation\ValidationException;

/**
 * Où ranger un colis retrouvé : un emplacement ouvert du dépôt de l'anomalie (celui de
 * la tournée, `mobile.depot.storable_location_statuses`). Sans dépôt connu (colis
 * jamais rangé, commande sans dépôt), ceux de l'organisation.
 */
final class AnomalyLocations
{
    /**
     * @return Builder<StockLocation>
     */
    public static function of(PackageAnomaly $anomaly): Builder
    {
        return StockLocation::query()->whereIn('status', (array) config('mobile.depot.storable_location_statuses'))
            ->when($anomaly->depot_id !== null,
                static fn (Builder $query) => $query->where('depot_id', $anomaly->depot_id),
                static fn (Builder $query) => $query->inOrganization($anomaly->organization_id));
    }

    public static function find(PackageAnomaly $anomaly, string $locationId): StockLocation
    {
        return self::of($anomaly)->whereKey($locationId)->first()
            ?? throw ValidationException::withMessages(['stockLocationId' => ['Emplacement inconnu ou fermé dans le dépôt de ce colis.']]);
    }
}
