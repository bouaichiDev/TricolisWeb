<?php

declare(strict_types=1);

namespace App\Modules\Resources\Services;

use App\Modules\Identity\Models\User;
use App\Modules\Resources\Enums\ResourceType;
use App\Modules\Resources\Models\ResourceCharacteristicVersion;
use App\Modules\Resources\Support\TrackedCharacteristics;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Model;

/**
 * Historique daté des caractéristiques fixes (véhicule, remorque, personne).
 *
 * `record()` s’appelle dans la transaction de l’Action d’écriture, après
 * l’écriture du modèle et avant l’audit.
 */
final class CharacteristicVersions
{
    private const string FORMAT = 'Y-m-d H:i:s.u';

    /**
     * Verrouille la ligne de la ressource. À appeler en premier dans la
     * transaction : une lecture simple avant le premier verrou fixerait le
     * cliché REPEATABLE READ et casserait la sérialisation de deux écritures.
     */
    public function lock(Model $resource): void
    {
        $locked = $resource->newQuery()->whereKey($resource->getKey())->lockForUpdate()->first();

        // Le modèle vient d’avant la transaction : on le remet à l’état verrouillé,
        // sinon une écriture concurrente validée entre-temps serait écrasée.
        if ($locked !== null) {
            $resource->setRawAttributes($locked->getAttributes(), true);
        }
    }

    /**
     * Écrit une version si une colonne suivie diffère de la dernière version
     * (comparaison normalisée) ; la première est toujours écrite.
     */
    public function record(Model $resource, ?User $user): ?ResourceCharacteristicVersion
    {
        $type = ResourceType::tryFrom($resource->getMorphClass());
        if ($type === null || TrackedCharacteristics::for($type) === []) {
            return null;
        }

        if ($resource->wasRecentlyCreated) {
            $resource->refresh(); // valeurs par défaut posées par la base
        }
        $current = TrackedCharacteristics::snapshot($resource, $type);
        $latest = ResourceCharacteristicVersion::query()
            ->where('resource_type', $type->value)->where('resource_id', $resource->getKey())
            ->orderByDesc('valid_from')->orderByDesc('id')
            ->first(); // lecture simple : la ligne de la ressource est déjà verrouillée

        if ($latest !== null
            && TrackedCharacteristics::canonical($latest->characteristics) === TrackedCharacteristics::canonical($current)) {
            return null;
        }

        $now = now();

        return ResourceCharacteristicVersion::create([
            'organization_id' => $resource->getAttribute('organization_id'),
            'resource_type' => $type->value,
            'resource_id' => $resource->getKey(),
            'valid_from' => $now->copy()->utc()->format(self::FORMAT),
            'characteristics' => $current,
            'created_by' => $user?->id,
            'created_at' => $now,
        ]);
    }

    /**
     * Caractéristiques en vigueur à `$at` : la dernière version dont
     * `valid_from <= $at`. Avant la première version, rend la première : on ne
     * connaît rien d’antérieur, et les caractéristiques d’alors sont au mieux
     * celles d’aujourd’hui. Null seulement sans aucune version.
     *
     * Filtré sur l’organisation : aucune lecture inter-organisations.
     *
     * @return array<string, mixed>|null
     */
    public function at(ResourceType $type, string $organizationId, string $resourceId, CarbonInterface $at): ?array
    {
        $base = fn () => ResourceCharacteristicVersion::query()
            ->where('organization_id', $organizationId)
            ->where('resource_type', $type->value)->where('resource_id', $resourceId);

        $version = $base()->where('valid_from', '<=', $at->copy()->utc()->format(self::FORMAT))
            ->orderByDesc('valid_from')->orderByDesc('id')->first()
            ?? $base()->orderBy('valid_from')->orderBy('id')->first();

        return $version?->characteristics;
    }

    /**
     * Dates d’effet des versions, de la plus ancienne à la plus récente
     * (instants UTC ; l’appelant les convertit au fuseau de l’organisation).
     *
     * @return list<CarbonImmutable>
     */
    public function validFromDates(ResourceType $type, string $organizationId, string $resourceId): array
    {
        return ResourceCharacteristicVersion::query()
            ->where('organization_id', $organizationId)
            ->where('resource_type', $type->value)->where('resource_id', $resourceId)
            ->orderBy('valid_from')->orderBy('id')->pluck('valid_from')
            ->map(fn ($date) => CarbonImmutable::parse($date, 'UTC'))->all();
    }
}
