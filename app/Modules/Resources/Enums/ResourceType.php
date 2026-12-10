<?php

declare(strict_types=1);

namespace App\Modules\Resources\Enums;

use App\Modules\Drivers\Models\Driver;
use App\Modules\Fleet\Models\Trailer;
use App\Modules\Fleet\Models\Vehicle;
use App\Modules\Resources\Models\HandlingEquipment;
use App\Shared\Database\MorphMap;

/**
 * Les quatre familles de ressources : une personne et trois moyens de transport.
 * La valeur est celle de la map polymorphe (`MorphMap`).
 */
enum ResourceType: string
{
    case Driver = MorphMap::DRIVER;
    case Vehicle = MorphMap::VEHICLE;
    case Trailer = MorphMap::TRAILER;
    case HandlingEquipment = MorphMap::HANDLING_EQUIPMENT;

    /**
     * Nom de classe du modèle, sans le charger : `HandlingEquipment` n’existe
     * pas encore tant que la tâche 4 de R3 n’est pas livrée.
     *
     * @return class-string<\Illuminate\Database\Eloquent\Model>
     */
    public function modelClass(): string
    {
        return match ($this) {
            self::Driver => Driver::class,
            self::Vehicle => Vehicle::class,
            self::Trailer => Trailer::class,
            self::HandlingEquipment => HandlingEquipment::class,
        };
    }

    /** Véhicule, remorque et engin sont des moyens de transport ; le chauffeur non. */
    public function isTransport(): bool
    {
        return $this !== self::Driver;
    }
}
