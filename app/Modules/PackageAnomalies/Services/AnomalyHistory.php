<?php

declare(strict_types=1);

namespace App\Modules\PackageAnomalies\Services;

use App\Modules\Audit\Models\AuditLog;
use App\Modules\Mobile\Sync\ReturnCodes;
use App\Modules\Orders\Models\OrderServicePackage;
use App\Modules\PackageAnomalies\Models\PackageAnomaly;
use App\Modules\Tours\Models\TourReturnLine;
use App\Modules\Tracking\Models\TrackingEvent;
use App\Shared\Database\MorphMap;
use Illuminate\Database\Eloquent\Builder;

/**
 * L'histoire d'un colis en anomalie, en une seule ligne de temps, la plus récente d'abord :
 * l'audit de l'anomalie, du colis et de ses lignes de service, plus les étapes de suivi de sa
 * commande. Lue avec `packages.view_anomalies`, et non `audit.view` : qui instruit une
 * anomalie voit ce qui est arrivé à ce colis, sans ouvrir tout le journal de l'organisation.
 */
final class AnomalyHistory
{
    /**
     * @return list<array<string, mixed>>
     */
    public function timeline(PackageAnomaly $anomaly): array
    {
        return collect($this->audits($anomaly))->merge($this->tracking($anomaly))
            ->sortByDesc(static fn (array $entry): string => $entry['at'].$entry['id'])->values()->all();
    }

    /**
     * Les lignes de retour du colis, de toutes ses tournées : le manque se lit ici.
     *
     * @return list<array<string, mixed>>
     */
    public function returnLines(PackageAnomaly $anomaly): array
    {
        $codes = ReturnCodes::all();
        $open = [...$codes['returnable'], $codes['unloaded']];

        return TourReturnLine::with(['tourReturn.tour:id,tour_number,tour_date', 'stockLocation:id,location_code', 'orderServicePackage:id,status'])
            ->where('package_id', $anomaly->package_id)->orderByDesc('updated_at')->get()
            ->map(static fn (TourReturnLine $line): array => [
                'id' => $line->id, 'tourId' => $line->tourReturn?->tour_id, 'tourNumber' => $line->tourReturn?->tour?->tour_number,
                'unloadedAt' => $line->unloaded_at?->toIso8601String(), 'unloadCondition' => $line->unload_condition, 'unloadReason' => $line->unload_reason,
                'confirmedAt' => $line->confirmed_at?->toIso8601String(), 'confirmCondition' => $line->confirm_condition, 'confirmReason' => $line->confirm_reason,
                'locationCode' => $line->stockLocation?->location_code, 'reconciledAt' => $line->tourReturn?->reconciled_at?->toIso8601String(),
                'missing' => $line->tourReturn?->reconciled_at !== null && $line->confirmed_at === null && in_array($line->orderServicePackage?->status, $open, true),
            ])->values()->all();
    }

    /**
     * @return list<array<string, mixed>>
     */
    private function audits(PackageAnomaly $anomaly): array
    {
        $lines = OrderServicePackage::where('package_id', $anomaly->package_id)->pluck('id');

        return AuditLog::with('user:id,first_name,last_name')->where('organization_id', $anomaly->organization_id)
            ->where(static fn (Builder $query) => $query
                ->where(static fn (Builder $own) => $own->where('entity_type', MorphMap::PACKAGE_ANOMALY)->where('entity_id', $anomaly->id))
                ->orWhere(static fn (Builder $package) => $package->where('entity_type', MorphMap::PACKAGE)->where('entity_id', $anomaly->package_id))
                ->orWhere(static fn (Builder $line) => $line->where('entity_type', MorphMap::ORDER_SERVICE_PACKAGE)->whereIn('entity_id', $lines)))
            ->orderByDesc('created_at')->orderByDesc('id')->get()
            ->map(static fn (AuditLog $log): array => [
                'id' => $log->id, 'kind' => 'audit', 'at' => $log->created_at?->toIso8601String(), 'action' => $log->action, 'entityType' => $log->entity_type,
                'userName' => $log->user?->fullName(), 'reason' => $log->new_values['reason'] ?? null, 'oldValues' => $log->old_values, 'newValues' => $log->new_values,
            ])->all();
    }

    /**
     * @return list<array<string, mixed>>
     */
    private function tracking(PackageAnomaly $anomaly): array
    {
        return TrackingEvent::where('organization_id', $anomaly->organization_id)->where('order_id', $anomaly->package?->order_id)->orderByDesc('occurred_at')->get()
            ->map(static fn (TrackingEvent $event): array => [
                'id' => $event->id, 'kind' => 'tracking', 'at' => $event->occurred_at?->toIso8601String(), 'action' => $event->event_type, 'status' => $event->status, 'description' => $event->description,
            ])->all();
    }
}
