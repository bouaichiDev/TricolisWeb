<?php

declare(strict_types=1);

namespace App\Modules\Tours\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Orders\Models\OrderServicePackage;
use App\Modules\PackageAnomalies\Services\AnomalyStockHold;
use App\Modules\Receptions\Enums\ReceptionPresence;
use App\Modules\Receptions\Models\ReceptionPackage;
use App\Modules\Statuses\Models\Status;
use App\Modules\Tours\Exceptions\ServicePackageConflict;
use App\Shared\Database\MorphMap;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Prépare un colis pour un service planifié : son état de préparation
 * (`order_service_packages.status`) prend un code du référentiel
 * (`order_service_package`). Un code qui exige un motif exige un commentaire.
 *
 * La ligne n'a pas de version : l'état vu par qui prépare (`$expectedStatus`)
 * en tient lieu. Changé entre-temps (un autre agent), conflit — jamais
 * d'écrasement. Le même état ne réécrit rien. Chaque préparation est auditée
 * (qui, quand, de → vers, commentaire, mode de saisie s'il est connu). La préparation s'arrête au chargement :
 * les états `$refusedTargets` (posés plus tard dans la chaîne de garde) ne se
 * posent pas ici, et un colis dans un état `$refusedSources` ne se re-prépare
 * pas. Un colis retourné au dépôt, lui, peut repartir, sauf si une anomalie le
 * retient (`AnomalyStockHold`) : il ne redevient pas « prêt », on peut encore le signaler.
 * De même d'un colis déclaré manquant à son dernier constat de réception : conflit
 * à la préparation à « prêt », qu'un constat ultérieur lève. Sans constat (la plupart
 * des colis n'ont pas de réception), rien ne change.
 */
final readonly class PrepareServicePackage
{
    public function __construct(private WriteAuditLog $audit) {}

    /**
     * @param  list<string>  $refusedTargets
     * @param  list<string>  $refusedSources
     */
    public function execute(OrderServicePackage $line, string $status, ?string $comment, ?string $expectedStatus, AuditContext $context, array $refusedTargets = [], array $refusedSources = [], ?string $entryMode = null): OrderServicePackage
    {
        if (in_array($status, $refusedTargets, true)) {
            throw ValidationException::withMessages(['status' => ['Cet état ne se pose pas à la préparation.']]);
        }

        $code = Status::where('source', MorphMap::ORDER_SERVICE_PACKAGE)->where('code', $status)->where('active', true)->first()
            ?? throw ValidationException::withMessages(['status' => ['État de préparation inconnu.']]);

        if ($code->requires_reason && trim((string) $comment) === '') {
            throw ValidationException::withMessages(['comment' => ["Précisez la raison : le commentaire est obligatoire pour « {$code->label} »."]]);
        }

        $mode = $entryMode === null ? [] : ['entryMode' => $entryMode];

        return DB::transaction(function () use ($line, $status, $comment, $expectedStatus, $context, $refusedSources, $mode): OrderServicePackage {
            $locked = OrderServicePackage::whereKey($line->getKey())->lockForUpdate()->firstOrFail();
            $current = $locked->status;

            if (in_array($current, $refusedSources, true)) {
                throw ValidationException::withMessages(['status' => ['Ce colis a quitté la préparation (chargé, déchargé ou livré) : son état ne se modifie plus ici.']]);
            }

            if ($current === $status) {
                // Le même état ne réécrit rien ; un commentaire ajouté est gardé au journal.
                if (trim((string) $comment) !== '') {
                    $this->audit->execute($context->organizationId, $context->user, 'order_service_package.noted', $locked,
                        null, ['status' => $status, 'comment' => $comment, ...$mode], null, $context->ipAddress);
                }

                return $locked;
            }

            if ($current !== $expectedStatus) {
                throw new ServicePackageConflict($locked);
            }

            if (in_array($status, (array) config('package_anomalies.refused_preparation_targets'), true)) {
                AnomalyStockHold::assertCirculates($locked);
            }

            // Déclaré manquant au dernier constat : personne ne l'a vu, il ne devient pas « prêt ». Un nouveau constat le corrige.
            if ($status === config('mobile.depot.preparation.ready') && ReceptionPackage::latestPresence($locked->package_id) === ReceptionPresence::MISSING) {
                throw new ServicePackageConflict($locked, 'Ce colis est déclaré manquant à la réception : corrigez d’abord le constat s’il a été retrouvé.');
            }

            $locked->forceFill(['status' => $status])->save();
            $this->audit->execute($context->organizationId, $context->user, 'order_service_package.prepared', $locked,
                ['status' => $current], ['status' => $status, 'comment' => $comment, ...$mode], null, $context->ipAddress);

            return $locked;
        });
    }
}
