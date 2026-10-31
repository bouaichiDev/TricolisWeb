<?php

declare(strict_types=1);

namespace App\Modules\Tours\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Orders\Models\OrderServicePackage;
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
 * (qui, quand, de → vers, commentaire).
 */
final readonly class PrepareServicePackage
{
    public function __construct(private WriteAuditLog $audit) {}

    public function execute(OrderServicePackage $line, string $status, ?string $comment, ?string $expectedStatus, AuditContext $context): OrderServicePackage
    {
        $code = Status::where('source', MorphMap::ORDER_SERVICE_PACKAGE)->where('code', $status)->where('active', true)->first()
            ?? throw ValidationException::withMessages(['status' => ['État de préparation inconnu.']]);

        if ($code->requires_reason && trim((string) $comment) === '') {
            throw ValidationException::withMessages(['comment' => ["Précisez la raison : le commentaire est obligatoire pour « {$code->label} »."]]);
        }

        return DB::transaction(function () use ($line, $status, $comment, $expectedStatus, $context): OrderServicePackage {
            $locked = OrderServicePackage::whereKey($line->getKey())->lockForUpdate()->firstOrFail();
            $current = $locked->status;

            if ($current === $status) {
                return $locked;
            }

            if ($current !== $expectedStatus) {
                throw new ServicePackageConflict($locked);
            }

            $locked->forceFill(['status' => $status])->save();
            $this->audit->execute($context->organizationId, $context->user, 'order_service_package.prepared', $locked,
                ['status' => $current], ['status' => $status, 'comment' => $comment], null, $context->ipAddress);

            return $locked;
        });
    }
}
