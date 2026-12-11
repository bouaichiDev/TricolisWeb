<?php

declare(strict_types=1);

namespace App\Modules\Tours\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Resources\Exceptions\NotEligible;
use App\Modules\Resources\Services\Eligibility;
use App\Modules\Tours\DTOs\CreateTourData;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Services\HomeDepotResolver;
use App\Modules\Tours\Services\TourReferenceResolver;
use App\Modules\Tours\Services\TourResourceAvailability;
use App\Modules\Tours\Services\TourResourceLocks;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;

/**
 * Crée une tournée dans l'organisation active.
 *
 * Les six références sont revérifiées ici, et pas seulement dans le Form
 * Request : l'Action doit rester sûre appelée directement, depuis un import ou
 * une commande console.
 *
 * Le chauffeur doit avoir le permis qu'exige la catégorie du véhicule (422 sur
 * `driverId`). Une tournée neuve n'a pas encore de prestation à juger.
 *
 * Sans dépôt saisi, la tournée prend celui du véhicule puis du chauffeur
 * ({@see HomeDepotResolver}).
 *
 * Chauffeur et véhicule doivent être disponibles sur la fenêtre de la tournée
 * (422 sur `driverId` ou `vehicleId`) : ils sont verrouillés d'abord, comme
 * partout ailleurs, puis contrôlés avant toute écriture.
 *
 * Une tournée créée directement dans un statut « parti » a ses ressources
 * figées tout de suite (`CaptureTourResources`).
 */
final readonly class CreateTourAction
{
    public function __construct(
        private TourReferenceResolver $references,
        private GenerateTourNumber $numbers,
        private WriteAuditLog $audit,
        private Eligibility $eligibility,
        private TourResourceLocks $locks,
        private TourResourceAvailability $availability,
        private HomeDepotResolver $homeDepots,
        private CaptureTourResources $capture,
    ) {}

    public function execute(CreateTourData $data, AuditContext $context): Tour
    {
        $attributes = $data->toAttributes($context->organizationId);

        $this->references->assert($attributes, $context->organizationId);
        $attributes['depot_id'] = $this->homeDepots->for($attributes, $context->organizationId);

        return DB::transaction(function () use ($attributes, $context): Tour {
            $this->locks->holders($attributes);
            $draft = new Tour($attributes);
            NotEligible::unless($this->eligibility->driverLicence($draft), 'driverId');
            $this->availability->assertNew($draft);

            // Le numero est attribue ici, sous verrou : le laisser saisir
            // produisait des doublons que la contrainte d'unicite refusait au
            // pire moment, une fois le formulaire rempli.
            $attributes['tour_number'] = $this->numbers->execute($context->organizationId);

            // Les sept totaux sont posés par défaut en base : sans relecture,
            // le modèle en mémoire les ignore et la réponse les rendrait nuls.
            $tour = Tour::create($attributes)->refresh();
            // Créée directement dans un statut « parti » : ressources figées comme à tout départ (Ruling 10).
            $this->capture->onStatusChange(null, $tour);

            $this->audit->execute(
                $context->organizationId,
                $context->user,
                'tour.created',
                $tour,
                null,
                $tour->only(['tour_number', 'tour_date', 'agency_id', 'status']),
                null,
                $context->ipAddress,
            );

            return $tour;
        }, TourResourceLocks::DEADLOCK_ATTEMPTS);
    }
}
