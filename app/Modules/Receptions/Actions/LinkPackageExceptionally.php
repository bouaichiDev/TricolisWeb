<?php

declare(strict_types=1);

namespace App\Modules\Receptions\Actions;

use App\Modules\Orders\Models\OrderLine;
use App\Modules\Packages\Models\Package;
use App\Modules\Packages\Services\PackageLineAllocator;
use App\Modules\Receptions\DTOs\ExceptionalLinkData;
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
 * Associe un colis existant à une réception, hors import (écart 4, C10) : un colis
 * importé sans la bonne réception, ou un colis inconnu identifié ensuite.
 *
 * Droit `packages.link_order_exceptional` (vérifié par l'appelant), motif obligatoire.
 * Sous contrôle : même organisation, même client que la réception, réception ouverte,
 * colis pas déjà dans cette réception ni attendu dans une autre réception encore
 * ouverte (il s'y constate). Le colis reste dans sa commande (`packages.order_id`
 * ne change pas) ; une ligne de cette commande peut lui être affectée en plus
 * (`package_order_lines`, par `PackageLineAllocator`). Audit `package.linked_exceptionally`.
 */
final readonly class LinkPackageExceptionally
{
    public function __construct(
        private ExceptionalCreationGuard $guard,
        private ExceptionalCreationRecorder $recorder,
        private PackageLineAllocator $allocator,
    ) {}

    public function execute(Reception $reception, ExceptionalLinkData $data, AuditContext $context): ReceptionPackage
    {
        $reason = $this->guard->reason($data->reason);

        return DB::transaction(function () use ($reception, $data, $reason, $context): ReceptionPackage {
            $locked = $this->guard->openReception($reception);
            $package = $this->package($locked, $data->packageBarcode);
            $exception = $this->guard->reportedUnknown($locked, $data->receptionExceptionId, (string) $package->barcode, 'packageBarcode');
            $this->guardNotExpectedElsewhere($locked, $package);

            $details = ['barcode' => $package->barcode, 'orderId' => $package->order_id, 'orderNumber' => $package->order?->order_number];
            if ($data->orderLineId !== null) {
                $line = OrderLine::where('order_id', $package->order_id)->whereKey($data->orderLineId)->first()
                    ?? throw ValidationException::withMessages(['orderLineId' => ['Cette ligne n’appartient pas à la commande du colis.']]);
                $this->allocator->allocate($package, $line, $data->quantity ?? 0.0, 'quantity');
                $details += ['orderLineId' => $line->id, 'quantity' => $data->quantity];
            }

            $link = ReceptionPackage::create(['reception_id' => $locked->id, 'package_id' => $package->id]);
            ReceptionMembership::touchAfterCommit([$locked->id]);
            $this->recorder->record(ExceptionalCreationKind::PACKAGE_LINK, 'package.linked_exceptionally', $locked, $package, $reason, $context,
                $details + ['receptionPackageId' => $link->id], null, $exception);

            return $link;
        });
    }

    /** Le colis, dans l'organisation et chez le client de la réception. */
    private function package(Reception $reception, string $barcode): Package
    {
        $package = $barcode === '' ? null : Package::with('order:id,organization_id,customer_id,order_number')
            ->where('barcode', $barcode)->whereHas('order', static fn ($order) => $order->where('organization_id', $reception->organization_id))
            ->lockForUpdate()->first();

        if ($package === null) {
            throw ValidationException::withMessages(['packageBarcode' => ['Aucun colis ne porte ce code-barres : créez-le exceptionnellement s’il n’a pas de fiche.']]);
        }
        if ($package->order?->customer_id !== $reception->customer_id) {
            throw ValidationException::withMessages(['packageBarcode' => ['Ce colis appartient à un autre client que celui de la réception.']]);
        }

        return $package;
    }

    /** Ni déjà dans cette réception, ni attendu dans une autre encore ouverte : il s'y constate. */
    private function guardNotExpectedElsewhere(Reception $reception, Package $package): void
    {
        $links = ReceptionPackage::with('reception:id,customer_id,external_number,status')->where('package_id', $package->id)->get();

        if ($links->contains('reception_id', $reception->id)) {
            throw ValidationException::withMessages(['packageBarcode' => ['Ce colis fait déjà partie de la réception : constatez-le.']]);
        }

        $open = $links->first(static fn (ReceptionPackage $link): bool => ! in_array($link->reception?->status, CheckReceptionPackage::CLOSED, true));
        if ($open !== null) {
            throw ValidationException::withMessages(['packageBarcode' => [
                "Ce colis est attendu dans la réception {$open->reception?->displayNumber()} : constatez-le là-bas.",
            ]]);
        }
    }
}
