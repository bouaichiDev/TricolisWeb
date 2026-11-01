<?php

declare(strict_types=1);

namespace App\Http\Resources\Api\V1\Drivers;

use App\Modules\Audit\Models\AuditLog;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Une entrée de l'historique d'une activité : le geste, son auteur, sa date, son
 * motif, et les valeurs avant et après, telles que l'audit les a retenues.
 *
 * @mixin AuditLog
 */
class DriverActivityHistoryResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        /** @var AuditLog $log */
        $log = $this->resource;

        return [
            'id' => $log->id, 'action' => $log->action, 'createdAt' => $log->created_at?->toIso8601String(),
            'userId' => $log->user_id, 'userName' => $log->user?->fullName(),
            'reason' => $log->new_values['reason'] ?? null, 'oldValues' => $log->old_values, 'newValues' => $log->new_values,
        ];
    }
}
