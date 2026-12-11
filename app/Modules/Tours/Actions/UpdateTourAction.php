<?php

declare(strict_types=1);

namespace App\Modules\Tours\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Resources\Exceptions\NotEligible;
use App\Modules\Resources\Services\Eligibility;
use App\Modules\Resources\Support\TourHolders;
use App\Modules\Tours\DTOs\UpdateTourData;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Services\TourReferenceResolver;
use App\Modules\Tours\Services\TourResourceAvailability;
use App\Modules\Tours\Services\TourResourceLocks;
use App\Modules\Tours\Services\TrailerCoupling;
use App\Shared\Support\AuditContext;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

/**
 * Modifie une tournée.
 *
 * Un changement de statut est audité séparément (`tour.status_changed`) : il
 * décrit un événement d'exploitation, pas une correction de saisie, et se
 * cherche autrement dans le journal.
 *
 * Changer le chauffeur, le véhicule ou la date rejuge la tournée telle qu'elle
 * serait après : permis du chauffeur et exigences de ses prestations. Un refus
 * est rendu en 422 sur le champ changé, avant toute écriture.
 *
 * Le nouveau chauffeur et le nouveau véhicule doivent être disponibles sur la
 * fenêtre de la tournée ; si la date ou les heures changent, ou si la tournée
 * quitte l'état annulé, toutes ses ressources le sont à nouveau (422 sur le
 * champ modifié, `tourDate` pour une réouverture).
 *
 * Changer ou retirer le véhicule d'une tournée attelée rejuge l'attelage
 * ({@see TrailerCoupling}, 422 `vehicleId`).
 *
 * À la première entrée dans le statut de départ, les ressources sont figées
 * (`CaptureTourResources`, idempotent, sans verrou de ressource).
 */
final readonly class UpdateTourAction
{
    public function __construct(
        private TourReferenceResolver $references,
        private WriteAuditLog $audit,
        private Eligibility $eligibility,
        private TourResourceLocks $locks,
        private TourResourceAvailability $availability,
        private CaptureTourResources $capture,
        private TrailerCoupling $coupling,
    ) {}

    public function execute(Tour $tour, UpdateTourData $data, AuditContext $context): Tour
    {
        $attributes = $data->attributes->all();

        if ($attributes === []) {
            return $tour;
        }

        $this->references->assert($attributes, $context->organizationId, $tour);

        // La fermeture peut être rejouée (interblocage) : elle ne modifie pas `$tour`
        // reçu, seulement la copie verrouillée ; l'appelant le retrouve à jour après.
        $updated = DB::transaction(function () use ($tour, $attributes, $context): Tour {
            // Ordre des verrous : ressources d'abord (nouveau chauffeur et nouveau
            // véhicule, plus toutes les ressources actuelles si la fenêtre bouge ou
            // si la tournée rouvre ; le portail a déjà pris chauffeur et véhicule),
            // tournée ensuite. Aucune lecture simple avant : l'instantané s'ouvre
            // après les verrous. La tournée verrouillée fige porteurs et prestations.
            $this->locks->forUpdate($tour, $attributes);
            $locked = Tour::whereKey($tour->id)->lockForUpdate()->firstOrFail();
            $this->coupling->assertVehicleChange($locked, $attributes);
            $this->assertEligible($locked, $attributes);
            $this->availability->assertChanges($locked, $attributes);

            $before = $locked->only(array_keys($attributes));
            $fromStatus = $locked->status?->value;
            $locked->update($attributes);
            $fresh = $locked->fresh();
            $after = $fresh->only(array_keys($attributes));

            if ($before === $after) {
                return $fresh;
            }

            $this->audit->execute(
                $context->organizationId,
                $context->user,
                'tour.updated',
                $locked,
                $before,
                $after,
                null,
                $context->ipAddress,
            );

            if (($before['status'] ?? null) !== ($after['status'] ?? null) && array_key_exists('status', $after)) {
                $this->audit->execute(
                    $context->organizationId,
                    $context->user,
                    'tour.status_changed',
                    $locked,
                    ['status' => $before['status'] ?? null],
                    ['status' => $after['status']],
                    null,
                    $context->ipAddress,
                );
            }
            // Première entrée dans le statut de départ : ressources figées, sous le verrou de la tournée.
            $this->capture->onStatusChange($fromStatus, $fresh);

            return $fresh;
        }, TourResourceLocks::DEADLOCK_ATTEMPTS);

        $tour->setRawAttributes($updated->getAttributes(), true);

        return $updated;
    }

    /** @param  array<string, mixed>  $attributes */
    private function assertEligible(Tour $tour, array $attributes): void
    {
        $field = $this->changedField($tour, $attributes);

        if ($field === null) {
            return;
        }

        $holders = TourHolders::of($tour)->withAttributes($attributes);

        NotEligible::unless($this->eligibility->driverLicence($tour, $holders), $field);
        NotEligible::unless($this->eligibility->forTour($tour, $holders), $field);
    }

    /**
     * Le champ qui porte le refus : le véhicule s'il change, sinon le
     * chauffeur, sinon la date. `null` si aucun des trois ne change.
     *
     * @param  array<string, mixed>  $attributes
     */
    private function changedField(Tour $tour, array $attributes): ?string
    {
        $current = ['vehicle_id' => $tour->vehicle_id, 'driver_id' => $tour->driver_id, 'tour_date' => $tour->tour_date?->toDateString()];

        foreach (['vehicle_id' => 'vehicleId', 'driver_id' => 'driverId', 'tour_date' => 'tourDate'] as $column => $field) {
            if (! array_key_exists($column, $attributes)) {
                continue;
            }

            $next = $column === 'tour_date' && $attributes[$column] !== null
                ? CarbonImmutable::parse((string) $attributes[$column])->toDateString()
                : $attributes[$column];

            if ($next !== $current[$column]) {
                return $field;
            }
        }

        return null;
    }
}
