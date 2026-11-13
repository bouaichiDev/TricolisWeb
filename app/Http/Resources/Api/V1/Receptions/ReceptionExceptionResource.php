<?php

declare(strict_types=1);

namespace App\Http\Resources\Api\V1\Receptions;

use App\Modules\Receptions\Models\ReceptionException;
use App\Modules\Statuses\Services\StatusLabels;
use App\Shared\Database\MorphMap;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Un colis inconnu signalé en réception : code lu, commentaire, photo, qui et
 * quand ; puis l'issue du traitement, qui et quand.
 *
 * @mixin ReceptionException
 */
class ReceptionExceptionResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        $name = static fn ($user): ?string => $user === null ? null : trim($user->first_name.' '.$user->last_name);

        return [
            'id' => $this->id,
            'receptionId' => $this->reception_id,
            'code' => $this->code,
            'comment' => $this->comment,
            'photoDocumentId' => $this->photo_document_id,
            'status' => $this->status,
            'statusLabel' => app(StatusLabels::class)->label(MorphMap::RECEPTION_EXCEPTION, $this->status),
            'reportedAt' => $this->reported_at?->toIso8601String(),
            'reportedBy' => $name($this->reporter),
            'resolution' => $this->resolution,
            'resolutionLabel' => $this->resolution === null ? null : config("receptions.exceptions.outcomes.{$this->resolution}.label"),
            'resolutionNote' => $this->resolution_note,
            'resolvedAt' => $this->resolved_at?->toIso8601String(),
            'resolvedBy' => $name($this->resolver),
        ];
    }
}
