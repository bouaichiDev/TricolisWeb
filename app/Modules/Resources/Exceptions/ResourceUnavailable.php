<?php

declare(strict_types=1);

namespace App\Modules\Resources\Exceptions;

use App\Modules\Resources\DTOs\AvailabilityResult;
use App\Modules\Resources\Enums\ResourceType;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Validation\ValidationException;

/**
 * La ressource n'est pas disponible sur la fenêtre de la tournée : 422 sur le champ de la requête, un message par
 * conflit (le premier en tête). Levée dans la transaction de l'Action, elle l'annule.
 *
 * Le nom affiché est celui que l'exploitant lit sur ses listes : le nom de la personne, l'immatriculation du
 * véhicule ou de la remorque, le code de l'engin (qui n'a pas d'immatriculation).
 *
 * @phpstan-import-type Conflict from AvailabilityResult
 */
final class ResourceUnavailable extends ValidationException
{
    /** Lève l'exception si le verdict signale au moins un conflit. */
    public static function unless(AvailabilityResult $result, string $field, ResourceType $type, Model $resource): void
    {
        if (! $result->available) {
            throw self::on($field, $type, $resource, $result);
        }
    }

    public static function on(string $field, ResourceType $type, Model $resource, AvailabilityResult $result): self
    {
        $name = self::nameOf($type, $resource);

        return self::withMessages([$field => array_map(fn (array $conflict): string => self::message($name, $conflict), $result->conflicts)]);
    }

    private static function nameOf(ResourceType $type, Model $resource): string
    {
        return (string) $resource->getAttribute(match ($type) {
            ResourceType::Driver => 'name',
            ResourceType::Vehicle, ResourceType::Trailer => 'registration_number',
            ResourceType::HandlingEquipment => 'code',
        });
    }

    /** @param  Conflict  $conflict */
    private static function message(string $name, array $conflict): string
    {
        $label = match ($conflict['kind']) {
            'busy' => "affecté à la tournée {$conflict['label']}",
            'outside_schedule' => 'hors horaires de travail',
            default => $conflict['label'],
        };

        return "{$name} n’est pas disponible : {$label} (".self::bounds($conflict['from'], $conflict['to']).').';
    }

    /**
     * Bornes rendues à l'heure murale de l'organisation (le décalage ISO la porte déjà) ; la date de fin est omise
     * quand elle est celle du début.
     */
    private static function bounds(string $from, string $to): string
    {
        $start = CarbonImmutable::parse($from);
        $end = CarbonImmutable::parse($to);
        $sameDay = $start->format('Y-m-d') === $end->format('Y-m-d');

        return $start->format('d/m/Y H:i').'–'.$end->format($sameDay ? 'H:i' : 'd/m/Y H:i');
    }
}
