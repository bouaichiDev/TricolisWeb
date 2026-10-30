<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync;

use App\Modules\Mobile\Services\CurrentMobileContext;
use App\Modules\Receptions\Models\Reception;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

/**
 * Retrouve, pour une opération, la réception visée : droit d'abord, puis
 * périmètre (organisation et dépôts servis, relus au moment de
 * l'application), sous verrou. Hors périmètre, la réception « n'existe pas » :
 * l'appareil n'apprend rien de ce qu'il ne voit pas.
 */
final class DepotReceptions
{
    public function locked(CurrentMobileContext $context, mixed $id, string $permission): Reception
    {
        if (! $context->can($permission)) {
            throw new AccessDeniedHttpException('Vous n’avez pas le droit de faire cette opération.');
        }

        $reception = is_string($id) && $context->depotIds() !== []
            ? Reception::where('organization_id', $context->organizationId())->whereIn('depot_id', $context->depotIds())
                ->whereKey($id)->lockForUpdate()->first()
            : null;

        return $reception ?? throw new NotFoundHttpException('Réception introuvable.');
    }
}
