<?php

declare(strict_types=1);

namespace App\Modules\Resources\Services;

use App\Modules\Resources\Enums\ResourceType;
use Illuminate\Database\Eloquent\Model;

/**
 * Retrouve une ressource par type et identifiant, dans une organisation.
 * Une ressource d’une autre organisation est indiscernable d’une absente : 404.
 */
final class ResourceResolver
{
    public function find(ResourceType $type, string $id, string $organizationId): Model
    {
        $class = $type->modelClass();

        /** @var Model $model */
        $model = $class::query()
            ->where('organization_id', $organizationId)
            ->whereKey($id)
            ->firstOrFail();

        return $model;
    }
}
