<?php

declare(strict_types=1);

namespace App\Modules\Receptions\Actions;

use App\Modules\Orders\Actions\RecalculateOrderTotals;
use App\Modules\Orders\Models\Order;
use App\Modules\Packages\Models\Package;
use App\Modules\Receptions\DTOs\ExceptionalPackageData;
use App\Modules\Receptions\Enums\ExceptionalCreationKind;
use App\Modules\Receptions\Models\Reception;
use App\Modules\Receptions\Models\ReceptionPackage;
use App\Modules\Receptions\Services\ExceptionalCreationGuard;
use App\Modules\Receptions\Services\ExceptionalCreationRecorder;
use App\Modules\Receptions\Services\ReceptionMembership;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Crée un colis physique arrivé sans fiche (écart 4, C8), jamais depuis le scan.
 *
 * Droit `packages.create_exceptional` (vérifié par l'appelant), motif obligatoire.
 * Le colis naît dans une commande **existante** du client de la réception (pas de
 * commande « à identifier »), dont le contenu est encore modifiable, avec un
 * code-barres unique sur toute la plateforme ; il est attendu dans la réception,
 * comme un colis importé (lien `expected` / `pending`). S'il résout un colis inconnu
 * signalé (écart 2), le code doit être celui signalé, et le signalement est traité
 * dans la même transaction. Audit `package.created_exceptionally`.
 */
final readonly class CreateExceptionalPackage
{
    public function __construct(
        private ExceptionalCreationGuard $guard,
        private ExceptionalCreationRecorder $recorder,
        private RecalculateOrderTotals $totals,
    ) {}

    public function execute(Reception $reception, ExceptionalPackageData $data, AuditContext $context): Package
    {
        $reason = $this->guard->reason($data->reason);

        return DB::transaction(function () use ($reception, $data, $reason, $context): Package {
            $locked = $this->guard->openReception($reception);
            $exception = $this->guard->reportedUnknown($locked, $data->receptionExceptionId, $data->barcode);
            $order = $this->order($locked, $data->orderId);

            if ($data->barcode === '' || Package::where('barcode', $data->barcode)->exists()) {
                throw ValidationException::withMessages(['barcode' => ['Un colis porte déjà ce code-barres : associez-le plutôt que d’en créer un.']]);
            }

            $package = $order->packages()->create(array_filter([
                'barcode' => $data->barcode, 'reference' => $data->reference, 'description' => $data->description, 'weight' => $data->weight,
            ], static fn ($value): bool => $value !== null));
            ReceptionPackage::create(['reception_id' => $locked->id, 'package_id' => $package->id]);
            $this->totals->execute($order);
            ReceptionMembership::touchAfterCommit([$locked->id]);

            $this->recorder->record(ExceptionalCreationKind::PACKAGE, 'package.created_exceptionally', $locked, $package, $reason, $context,
                ['barcode' => $package->barcode, 'orderId' => $order->id, 'orderNumber' => $order->order_number], null, $exception);

            return $package;
        });
    }

    /** Une commande existante du client de la réception, dont le contenu peut encore changer. */
    private function order(Reception $reception, string $orderId): Order
    {
        $order = Order::where('organization_id', $reception->organization_id)->where('customer_id', $reception->customer_id)
            ->whereKey($orderId)->lockForUpdate()->first();

        if ($order === null) {
            throw ValidationException::withMessages(['orderId' => ['Commande introuvable chez le client de cette réception.']]);
        }
        if (! $order->allowsContentChanges()) {
            throw ValidationException::withMessages(['orderId' => ["La commande {$order->order_number} n’accepte plus de nouveau colis (statut {$order->status?->label()})."]]);
        }

        return $order;
    }
}
