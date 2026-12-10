<?php

declare(strict_types=1);

namespace App\Modules\Resources\Support;

use App\Modules\Resources\Enums\ResourceType;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Rattrapage des versions : une version par véhicule, remorque et personne
 * sans aucune version, datée de cet instant (UTC), sans auteur.
 *
 * Idempotent (les ressources déjà versionnées sont ignorées) et traité par
 * paquets, jamais tout en mémoire.
 */
final class BackfillCharacteristicVersions
{
    private const int CHUNK = 500;

    public function __invoke(): void
    {
        $at = now()->utc()->format('Y-m-d H:i:s.u');

        foreach ([ResourceType::Vehicle, ResourceType::Trailer, ResourceType::Driver] as $type) {
            $class = $type->modelClass();
            $table = (new $class)->getTable();

            $class::query()
                ->whereNotExists(fn ($query) => $query->select(DB::raw(1))
                    ->from('resource_characteristic_versions as rcv')
                    ->where('rcv.resource_type', $type->value)
                    ->whereColumn('rcv.resource_id', "{$table}.id"))
                ->chunkById(self::CHUNK, function ($resources) use ($type, $at): void {
                    DB::table('resource_characteristic_versions')->insert(
                        $resources->map(fn (Model $resource): array => [
                            'id' => (string) Str::ulid(),
                            'organization_id' => $resource->getAttribute('organization_id'),
                            'resource_type' => $type->value,
                            'resource_id' => $resource->getKey(),
                            'valid_from' => $at,
                            'characteristics' => json_encode(TrackedCharacteristics::snapshot($resource, $type)),
                            'created_by' => null,
                            'created_at' => now(),
                        ])->all(),
                    );
                });
        }
    }
}
