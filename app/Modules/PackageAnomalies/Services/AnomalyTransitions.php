<?php

declare(strict_types=1);

namespace App\Modules\PackageAnomalies\Services;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\PackageAnomalies\Exceptions\PackageAnomalyConflict;
use App\Modules\PackageAnomalies\Models\PackageAnomaly;
use App\Modules\Statuses\Services\StatusMachine;
use App\Shared\Database\MorphMap;
use App\Shared\Support\AuditContext;

/**
 * Le seul chemin d'un changement de statut d'anomalie : la transition vient du
 * référentiel (`status_transitions`), et chacune est auditée, ancien et nouveau
 * statut (`package_anomaly.*`). L'appelant est dans une transaction, anomalie
 * verrouillée (`lock`).
 */
final readonly class AnomalyTransitions
{
    public function __construct(private StatusMachine $machine, private WriteAuditLog $audit) {}

    /**
     * Relit l'anomalie sous verrou. Une version donnée et périmée, ou une anomalie
     * résolue, refuse le geste.
     */
    public function lock(PackageAnomaly $anomaly, ?int $version = null): PackageAnomaly
    {
        $locked = PackageAnomaly::whereKey($anomaly->getKey())->lockForUpdate()->firstOrFail();

        if ($version !== null && $locked->version !== $version) {
            throw PackageAnomalyConflict::stale();
        }
        if ($locked->isFinal()) {
            throw PackageAnomalyConflict::alreadyResolved();
        }

        return $locked;
    }

    public function allows(PackageAnomaly $anomaly, string $target): bool
    {
        return $this->machine->allows(MorphMap::PACKAGE_ANOMALY, $anomaly->status, $target);
    }

    /**
     * @param  array<string, mixed>  $attributes  colonnes écrites avec le statut
     * @param  array<string, mixed>  $values  ce que l'audit retient en plus du statut
     */
    public function apply(PackageAnomaly $locked, string $target, string $action, array $attributes, array $values, AuditContext $context): PackageAnomaly
    {
        if (! $this->allows($locked, $target)) {
            throw PackageAnomalyConflict::notAllowed();
        }

        $old = $locked->status;
        $locked->forceFill([...$attributes, 'status' => $target, 'version' => $locked->version + 1])->save();
        $this->audit->execute($context->organizationId, $context->user, "package_anomaly.{$action}", $locked,
            ['status' => $old], ['status' => $target, ...$values], null, $context->ipAddress);

        return $locked;
    }
}
