<?php

declare(strict_types=1);

namespace App\Modules\ProviderPortal\Actions;

use App\Modules\ProviderPortal\Services\ProviderTourScope;
use App\Modules\Tours\Actions\AdvanceTourStop;
use App\Modules\Tours\Models\TourStop;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;

/**
 * Faire avancer un arrêt d'une tournée du fournisseur courant : la tournée est
 * relue **dans son périmètre**, sous verrou, puis `AdvanceTourStop` applique
 * le cycle encadré (arrivé, terminé, passé avec motif) à l'heure du serveur.
 */
final readonly class ExecuteProviderStop
{
    public const array ARRIVE_FROM = AdvanceTourStop::ARRIVE_FROM;

    public const array COMPLETE_FROM = AdvanceTourStop::COMPLETE_FROM;

    public const array SKIP_FROM = AdvanceTourStop::SKIP_FROM;

    public function __construct(private ProviderTourScope $tours, private AdvanceTourStop $advance) {}

    public function arrive(string $tourId, string $stopId, AuditContext $context): TourStop
    {
        return DB::transaction(fn (): TourStop => $this->advance->arrive($this->tours->tour($tourId, lock: true), $stopId, now(), $context));
    }

    public function complete(string $tourId, string $stopId, AuditContext $context): TourStop
    {
        return DB::transaction(fn (): TourStop => $this->advance->complete($this->tours->tour($tourId, lock: true), $stopId, now(), $context));
    }

    public function skip(string $tourId, string $stopId, string $reason, AuditContext $context): TourStop
    {
        return DB::transaction(fn (): TourStop => $this->advance->skip($this->tours->tour($tourId, lock: true), $stopId, $reason, $context));
    }
}
