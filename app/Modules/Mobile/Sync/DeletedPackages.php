<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync;

use App\Modules\Audit\Models\AuditLog;
use App\Shared\Database\MorphMap;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;

/**
 * Les colis supprimés depuis `since`, lus dans l'audit : le colis lui-même
 * (`deleted`), ou la commande qui l'emportait (`deleted`, contenu remplacé au
 * ré-import : `updated`), dont l'audit cite alors les colis (`PACKAGE_IDS`).
 *
 * Sans cela, un colis supprimé resterait sur l'appareil : les colis ne sont pas un
 * instantané, et un appareil qui synchronise tous les jours ne reçoit jamais de 410.
 * Ces identifiants ne disent rien de plus que « cet identifiant n'existe plus » : ils
 * sont servis à toute l'organisation, le dépôt d'un colis disparu n'étant plus connu
 * à coup sûr, et l'appareil ignore une tombstone d'un colis qu'il n'a pas.
 */
final class DeletedPackages
{
    public const string PACKAGE_IDS = 'packageIds';

    /**
     * @return list<string>
     */
    public static function since(string $organizationId, CarbonImmutable $since): array
    {
        return AuditLog::where('organization_id', $organizationId)->where('created_at', '>=', $since)
            ->where(static fn (Builder $audit) => $audit->where(static fn (Builder $package) => $package->where('entity_type', MorphMap::PACKAGE)->where('action', 'deleted'))
                ->orWhere(static fn (Builder $order) => $order->where('entity_type', MorphMap::ORDER)->whereIn('action', ['deleted', 'updated'])->whereNotNull('old_values->'.self::PACKAGE_IDS)))
            ->get(['entity_type', 'entity_id', 'old_values'])
            ->flatMap(static fn (AuditLog $audit): array => $audit->entity_type === MorphMap::PACKAGE ? [$audit->entity_id] : (array) ($audit->old_values[self::PACKAGE_IDS] ?? []))
            ->values()->all();
    }
}
