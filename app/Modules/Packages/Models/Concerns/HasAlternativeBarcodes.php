<?php

declare(strict_types=1);

namespace App\Modules\Packages\Models\Concerns;

use App\Modules\Packages\Models\PackageBarcode;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * La résolution centrale d'un code scanné : la référence principale (`barcode`) ou un code alternatif actif du colis.
 * Tout scan côté serveur (dépôt, chauffeur, réception, palette) passe par `withCode`, jamais par `barcode` seul.
 */
trait HasAlternativeBarcodes
{
    /**
     * @return HasMany<PackageBarcode, $this>
     */
    public function activeBarcodes(): HasMany
    {
        return $this->hasMany(PackageBarcode::class, 'package_id')->where('status', PackageBarcode::ACTIVE);
    }

    /**
     * Le colis que désigne ce code : sa référence principale, ou un code alternatif actif.
     *
     * @param  Builder<static>  $query
     */
    public function scopeWithCode(Builder $query, string $code): void
    {
        $code = trim($code);
        $query->where(static fn (Builder $found) => $found->where('barcode', $code)
            ->orWhereIn('id', PackageBarcode::select('package_id')->where('code', $code)->where('status', PackageBarcode::ACTIVE)));
    }

    /** Les codes alternatifs actifs, servis à l'appareil (scan hors ligne). @return list<string> */
    public function aliasCodes(): array
    {
        return $this->relationLoaded('activeBarcodes') ? $this->activeBarcodes->pluck('code')->values()->all() : [];
    }
}
