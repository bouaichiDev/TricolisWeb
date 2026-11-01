<?php

declare(strict_types=1);

namespace App\Modules\Tours\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Orders\Models\OrderServicePackage;
use App\Modules\PackageAnomalies\Services\ReturnAnomalies;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Models\TourReturn;
use App\Modules\Tours\Models\TourReturnLine;
use App\Modules\Tours\Services\TourDeparture;
use App\Modules\Tours\Services\TruckLines;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Le dépôt clôt le rapprochement du retour d'une tournée. Seulement une fois
 * le déchargement fini (`TourDeparture::isClosable`) : le chauffeur l'a déclaré
 * et la tournée est partie, ou son statut est terminal. Avant le départ, clore
 * cacherait pour de bon le vrai retour.
 *
 * Les écarts sont audités (`tour.return_reconciled`), jamais effacés : colis
 * attendus en retour (dans le camion, ou déchargés) mais non confirmés — non
 * retrouvés, motif exigé —, états différents entre chauffeur et dépôt, colis
 * confirmés sans scan du chauffeur. Un colis non retrouvé garde son état et sa
 * ligne de retour, sans confirmation : c'est la donnée durable de ce manque ; il
 * reste hors du stock et peut encore être confirmé plus tard. Une anomalie de colis
 * s'ouvre pour lui (`ReturnAnomalies`) : un responsable enquête et décide, le stock
 * comptable ne bouge pas. Le statut de la tournée n'est pas modifié. Un retour déjà
 * clos ne réécrit rien.
 */
final readonly class ReconcileTourReturn
{
    public function __construct(private WriteAuditLog $audit, private ReturnAnomalies $anomalies) {}

    /**
     * @param  array{returnable: list<string>, unloaded: string, returned: string, delivered: string}  $codes  codes `order_service_package` (configuration)
     */
    public function execute(Tour $tour, ?string $reason, array $codes, AuditContext $context): TourReturn
    {
        return DB::transaction(function () use ($tour, $reason, $codes, $context): TourReturn {
            $return = TourReturn::firstOrCreate(['tour_id' => $tour->id], ['organization_id' => $tour->organization_id, 'depot_id' => $tour->depot_id]);
            $return = TourReturn::whereKey($return->id)->lockForUpdate()->firstOrFail();
            if ($return->reconciled_at !== null) {
                return $return;
            }
            $current = Tour::findOrFail($tour->id);
            if (! TourDeparture::isClosable($current, $return)) {
                throw ValidationException::withMessages(['tourId' => [TourDeparture::hasDeparted($current)
                    ? 'Le chauffeur n’a pas terminé son déchargement : attendez sa déclaration, ou que la tournée soit terminée.'
                    : 'Cette tournée n’est pas encore partie : son retour ne se clôt qu’après le départ, ou une fois la tournée terminée.',
                ]]);
            }

            $barcode = static fn (?OrderServicePackage $line, string $fallback): string => (string) ($line?->package?->barcode ?? $fallback);
            $notFound = TruckLines::inTruck($tour, [...$codes['returnable'], $codes['unloaded']]);
            $missing = $notFound->map(static fn (OrderServicePackage $line): string => $barcode($line, $line->id))->sort()->values()->all();
            $reason = trim((string) $reason) === '' ? null : trim((string) $reason);
            if ($missing !== [] && $reason === null) {
                throw ValidationException::withMessages(['reason' => [
                    'Des colis attendus en retour ne sont pas confirmés ('.implode(', ', $missing).') : retrouvez-les, ou précisez pourquoi.',
                ]]);
            }

            $notFound->each(fn (OrderServicePackage $line) => $this->anomalies->missing($tour, $line, self::keepMissing($return, $line, $codes['returnable']), $reason, $context));
            $lines = $return->lines()->with('orderServicePackage.package:id,barcode')->get();
            $list = static fn (callable $keep): array => $lines->filter($keep)
                ->map(static fn (TourReturnLine $line): string => $barcode($line->orderServicePackage, $line->order_service_package_id))->sort()->values()->all();
            $mismatch = $list(static fn (TourReturnLine $line): bool => $line->unload_condition !== null && $line->confirm_condition !== null
                && $line->unload_condition !== $line->confirm_condition);
            $notScanned = $list(static fn (TourReturnLine $line): bool => $line->confirmed_at !== null && $line->unloaded_at === null);

            $return->forceFill([
                'reconciled_at' => now(), 'reconciled_by' => $context->user?->id, 'reconciliation_reason' => $reason, 'version' => $return->version + 1,
            ])->save();
            $this->audit->execute($context->organizationId, $context->user, 'tour.return_reconciled', $tour, null, [
                'tourReturnId' => $return->id, 'missing' => $missing, 'conditionMismatch' => $mismatch, 'notScannedByDriver' => $notScanned, 'reason' => $reason,
            ], null, $context->ipAddress);

            return $return;
        });
    }

    /**
     * La ligne de retour d'un colis non retrouvé. Encore dans un état « à
     * décharger », il n'a été ni scanné ni confirmé dans ce cycle : ce que la
     * ligne porterait d'un cycle précédent ne compte plus.
     *
     * @param  list<string>  $returnable
     */
    private static function keepMissing(TourReturn $return, OrderServicePackage $line, array $returnable): TourReturnLine
    {
        $row = TourReturnLine::firstOrNew(['tour_return_id' => $return->id, 'order_service_package_id' => $line->id], ['package_id' => $line->package_id]);
        if (in_array($line->status, $returnable, true)) {
            $row->fill([...TourReturnLine::NO_UNLOAD, ...TourReturnLine::NO_CONFIRMATION]);
        }
        $row->save();

        return $row;
    }
}
