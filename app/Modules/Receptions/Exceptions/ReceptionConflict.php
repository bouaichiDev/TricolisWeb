<?php

declare(strict_types=1);

namespace App\Modules\Receptions\Exceptions;

use App\Modules\Receptions\Models\ReceptionPackage;
use Illuminate\Http\JsonResponse;
use RuntimeException;

/**
 * Le colis a changé depuis que l'agent l'a vu : un autre l'a constaté.
 *
 * Rendu en 409 avec l'état serveur, pour que l'appareil affiche le conflit
 * au lieu d'écraser ce qui a déjà été accepté.
 */
final class ReceptionConflict extends RuntimeException
{
    public function __construct(public readonly ReceptionPackage $current)
    {
        parent::__construct('Ce colis a déjà été constaté par un autre agent.');
    }

    public function render(): JsonResponse
    {
        return response()->json([
            'message' => $this->getMessage(),
            'code' => 'conflict',
            'current' => [
                'id' => $this->current->id,
                'presence' => $this->current->presence->value,
                'condition' => $this->current->condition->value,
                'status' => $this->current->status,
                'comment' => $this->current->comment,
                'checkedAt' => $this->current->checked_at?->toIso8601String(),
                'version' => $this->current->version,
            ],
        ], 409);
    }
}
