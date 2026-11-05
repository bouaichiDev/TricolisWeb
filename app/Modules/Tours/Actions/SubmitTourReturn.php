<?php

declare(strict_types=1);

namespace App\Modules\Tours\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Orders\Models\OrderServicePackage;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Models\TourReturn;
use App\Modules\Tours\Services\TourDeparture;
use App\Modules\Tours\Services\TruckCustody;
use App\Modules\Tours\Services\TruckLines;
use App\Shared\Support\AuditContext;
use Carbon\CarbonInterface;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Le chauffeur déclare la fin du déchargement de sa tournée : le retour est
 * soumis (heure serveur, heure de l'appareil, auteur), à confirmer par le
 * dépôt. Les colis encore dans le camion — chargés sur cette tournée, dans un
 * état « à décharger » (`mobile.returns.returnable`) — exigent un motif, et
 * sont notés dans l'audit `tour.return_submitted` ; un colis livré n'est pas
 * attendu en retour. Un retour déjà soumis ne réécrit rien (rejeu, double
 * appui) : la première déclaration fait foi. Le statut de la tournée n'est pas
 * modifié (le chauffeur la termine par `tour.complete`, ou le back-office). Une tournée pas encore partie
 * (`TourDeparture::hasDeparted`) n'a pas de fin de déchargement : refus.
 */
final readonly class SubmitTourReturn
{
    public function __construct(private WriteAuditLog $audit) {}

    /**
     * @param  list<string>  $returnable  codes `order_service_package` encore « dans le camion »
     */
    public function execute(Tour $tour, ?string $reason, ?CarbonInterface $at, array $returnable, AuditContext $context): TourReturn
    {
        return DB::transaction(function () use ($tour, $reason, $at, $returnable, $context): TourReturn {
            $return = TourReturn::firstOrCreate(['tour_id' => $tour->id], ['organization_id' => $tour->organization_id, 'depot_id' => $tour->depot_id]);
            $return = TourReturn::whereKey($return->id)->lockForUpdate()->firstOrFail();
            if ($return->submitted_at !== null) {
                return $return;
            }
            if (! TourDeparture::hasDeparted(Tour::findOrFail($tour->id))) {
                throw ValidationException::withMessages(['tourId' => ['Cette tournée n’est pas encore partie : son déchargement ne peut pas être terminé.']]);
            }

            $left = TruckCustody::withDriver(TruckLines::inTruck($tour, $returnable), $tour)
                ->map(static fn (OrderServicePackage $line): string => (string) ($line->package?->barcode ?? $line->id))->sort()->values()->all();
            $reason = trim((string) $reason) === '' ? null : trim((string) $reason);
            if ($left !== [] && $reason === null) {
                throw ValidationException::withMessages(['reason' => [
                    'Des colis sont encore dans le camion ('.implode(', ', $left).') : déchargez-les, ou précisez pourquoi ils y restent.',
                ]]);
            }

            $return->forceFill([
                'submitted_at' => now(), 'submitted_at_device' => $at?->copy()->utc(), 'submitted_by' => $context->user?->id,
                'submission_reason' => $reason, 'version' => $return->version + 1,
            ])->save();
            $this->audit->execute($context->organizationId, $context->user, 'tour.return_submitted', $tour, null,
                ['tourReturnId' => $return->id, 'reason' => $reason, 'leftInTruck' => $left], null, $context->ipAddress);

            return $return;
        });
    }
}
