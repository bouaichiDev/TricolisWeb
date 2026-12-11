<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync;

use App\Modules\Receptions\Models\ReceptionException;
use App\Modules\Receptions\Support\ExceptionCodes;

/**
 * Les colis inconnus signalés et encore ouverts d'un dépôt, côté application :
 * un instantané (`receptionExceptions`, liste entière, dans `SnapshotEtag`). Une
 * exception traitée au back-office en sort ; l'appareil la retire.
 */
final class ReceptionExceptionRows
{
    /**
     * @return list<array<string, mixed>>
     */
    public static function openAt(string $organizationId, string $depotId): array
    {
        return ReceptionException::where('organization_id', $organizationId)->where('status', ExceptionCodes::open())
            ->whereHas('reception', static fn ($reception) => $reception->where('organization_id', $organizationId)->where('depot_id', $depotId))
            ->orderBy('id')->get()->map(static fn (ReceptionException $exception): array => self::row($exception))->values()->all();
    }

    /**
     * @return array<string, mixed>
     */
    public static function row(ReceptionException $exception): array
    {
        return [
            'id' => $exception->id, 'receptionId' => $exception->reception_id, 'code' => $exception->code, 'comment' => $exception->comment,
            'status' => $exception->status, 'hasPhoto' => $exception->photo_document_id !== null,
            'reportedAt' => $exception->reported_at?->toIso8601String(),
        ];
    }
}
