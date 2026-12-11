<?php

declare(strict_types=1);

namespace App\Modules\Tours\Services;

use App\Modules\Audit\Models\AuditLog;
use App\Shared\Database\MorphMap;
use Illuminate\Support\Facades\Config;

/**
 * Le dernier chargement audité de chaque ligne : le seul fait qui dise où est un colis (`new_values.tourId`),
 * quand il y est monté (`created_at`) et par quel compte (`user_id`). Seule l'opération de chargement écrit cet
 * audit, sous le compte du chauffeur affecté à ce moment : l'auteur est donc une preuve côté serveur.
 */
final class LastLoads
{
    /**
     * `$locked` : par une lecture verrouillante, à faire sous le verrou de la ligne. Une lecture simple rend l'instantané de la transaction
     * (`REPEATABLE READ`) : le chargement d'un autre, validé avant l'obtention du verrou, n'y est pas, et décider dessus croirait le colis encore là.
     *
     * @param  list<string>  $lineIds
     * @return array<string, AuditLog> ligne => son dernier chargement
     */
    public static function of(array $lineIds, bool $locked = false): array
    {
        // Par paquets : une semaine de tournées parties porte des dizaines de milliers de lignes, trop pour une seule liste de paramètres.
        $last = [];
        foreach (array_chunk($lineIds, Config::integer('mobile.sync.id_chunk')) as $chunk) {
            $audits = AuditLog::where('action', TruckLines::LOADED_ACTION)->where('entity_type', MorphMap::ORDER_SERVICE_PACKAGE)->whereIn('entity_id', $chunk)
                ->when($locked, static fn ($query) => $query->sharedLock())
                ->orderBy('created_at')->orderBy('id')->get(['entity_id', 'organization_id', 'user_id', 'new_values', 'created_at']);
            foreach ($audits as $audit) {
                $last[$audit->entity_id] = $audit;
            }
        }

        return $last;
    }
}
