<?php

declare(strict_types=1);

namespace App\Modules\Resources\Services;

use App\Modules\Resources\Enums\ResourceType;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\ModelNotFoundException;

/**
 * Retrouve une ressource par type et identifiant, dans une organisation.
 * Une ressource d’une autre organisation est indiscernable d’une absente : 404.
 */
final class ResourceResolver
{
    public function find(ResourceType $type, string $id, string $organizationId): Model
    {
        $class = $type->modelClass();

        // Le modèle des engins n’existe pas avant la tâche 4 de R3.
        if (! class_exists($class)) {
            throw (new ModelNotFoundException)->setModel($class, [$id]);
        }

        /** @var Model $model */
        $model = $class::query()
            ->where('organization_id', $organizationId)
            ->whereKey($id)
            ->firstOrFail();

        return $model;
    }
}
