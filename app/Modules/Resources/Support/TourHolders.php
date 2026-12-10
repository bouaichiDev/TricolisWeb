<?php

declare(strict_types=1);

namespace App\Modules\Resources\Support;

use App\Modules\Resources\Enums\QualificationTarget;
use App\Modules\Resources\Models\ResourceQualification;
use App\Modules\Tours\Models\Tour;
use App\Shared\Database\MorphMap;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

/**
 * Qui, sur une tournée, peut porter une aptitude : chauffeur et équipage
 * (personnes), véhicule, remorques et engins (moyens de transport), à la date
 * de la tournée.
 *
 * L'ensemble est une valeur : une Action le lit tel qu'il est, puis le modifie
 * (`without…`, `withAttributes`) pour juger la tournée **après** son
 * changement, avant d'écrire quoi que ce soit.
 */
final readonly class TourHolders
{
    /**
     * @param  list<string>  $crewIds
     * @param  list<string>  $trailerIds
     * @param  list<string>  $equipmentIds
     */
    public function __construct(
        public string $organizationId,
        public CarbonImmutable $date,
        public ?string $driverId,
        public array $crewIds,
        public ?string $vehicleId,
        public array $trailerIds,
        public array $equipmentIds,
    ) {}

    /** La tournée telle qu'enregistrée ; une tournée pas encore créée n'a ni équipage, ni remorque, ni engin. */
    public static function of(Tour $tour): self
    {
        $linked = static fn (string $table, string $column): array => $tour->exists
            ? DB::table($table)->where('tour_id', $tour->id)->pluck($column)->map(static fn ($id): string => (string) $id)->all()
            : [];

        return new self(
            (string) $tour->organization_id,
            CarbonImmutable::parse($tour->tour_date->toDateString()),
            $tour->driver_id,
            $linked('tour_crew_members', 'driver_id'),
            $tour->vehicle_id,
            $linked('tour_trailers', 'trailer_id'),
            $linked('tour_handling_equipment', 'handling_equipment_id'),
        );
    }

    /**
     * Applique les colonnes modifiées de la tournée (`driver_id`, `vehicle_id`, `tour_date`).
     *
     * @param  array<string, mixed>  $attributes
     */
    public function withAttributes(array $attributes): self
    {
        return new self(
            $this->organizationId,
            array_key_exists('tour_date', $attributes) ? CarbonImmutable::parse((string) $attributes['tour_date'])->startOfDay() : $this->date,
            array_key_exists('driver_id', $attributes) ? $attributes['driver_id'] : $this->driverId,
            $this->crewIds,
            array_key_exists('vehicle_id', $attributes) ? $attributes['vehicle_id'] : $this->vehicleId,
            $this->trailerIds,
            $this->equipmentIds,
        );
    }

    public function withoutCrewMember(string $driverId): self
    {
        return new self($this->organizationId, $this->date, $this->driverId, self::except($this->crewIds, $driverId),
            $this->vehicleId, $this->trailerIds, $this->equipmentIds);
    }

    public function withoutTrailer(string $trailerId): self
    {
        return new self($this->organizationId, $this->date, $this->driverId, $this->crewIds,
            $this->vehicleId, self::except($this->trailerIds, $trailerId), $this->equipmentIds);
    }

    public function withoutEquipment(string $equipmentId): self
    {
        return new self($this->organizationId, $this->date, $this->driverId, $this->crewIds,
            $this->vehicleId, $this->trailerIds, self::except($this->equipmentIds, $equipmentId));
    }

    /**
     * Les porteurs possibles d'une aptitude de cette cible, par type de ressource.
     *
     * @return array<string, list<string>>
     */
    public function for(QualificationTarget $target): array
    {
        if ($target === QualificationTarget::Person) {
            return [MorphMap::DRIVER => array_values(array_filter([$this->driverId, ...$this->crewIds]))];
        }

        return [
            MorphMap::VEHICLE => array_values(array_filter([$this->vehicleId])),
            MorphMap::TRAILER => $this->trailerIds,
            MorphMap::HANDLING_EQUIPMENT => $this->equipmentIds,
        ];
    }

    /** L'attribution est-elle portée par l'un des porteurs de cette cible ? */
    public function holds(QualificationTarget $target, ResourceQualification $grant): bool
    {
        return in_array($grant->resource_id, $this->for($target)[$grant->resource_type] ?? [], true);
    }

    /**
     * Tous les porteurs, toutes cibles confondues.
     *
     * @return array<string, list<string>>
     */
    public function all(): array
    {
        return array_filter($this->for(QualificationTarget::Person) + $this->for(QualificationTarget::Transport));
    }

    /**
     * @param  list<string>  $ids
     * @return list<string>
     */
    private static function except(array $ids, string $id): array
    {
        return array_values(array_filter($ids, static fn (string $kept): bool => $kept !== $id));
    }
}
