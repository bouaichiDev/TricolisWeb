<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync;

use App\Modules\Orders\Models\OrderService;
use App\Modules\Orders\Models\OrderServicePackage;
use App\Modules\Packages\Models\Package;
use App\Modules\Receptions\Models\Reception;
use App\Modules\Receptions\Models\ReceptionPackage;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Models\TourStop;
use App\Shared\Database\MorphMap;
use Illuminate\Database\Eloquent\Builder;

/**
 * Ce qu'une opération concerne réellement, relu par le serveur au moment de l'enregistrer : chaque identifiant de la charge utile
 * n'y entre que s'il existe dans l'organisation. Un faux identifiant ne laisse rien ; la cible dite par l'appareil n'y entre pas.
 * Lecture simple des champs communs des opérations, en un seul endroit : un refus `invalid` n'a rien validé, tout est contrôlé ici.
 */
final class OperationReferences
{
    /**
     * @param  array<string, mixed>  $operation
     * @return list<array{0: string, 1: string}> type, identifiant
     */
    public static function of(array $operation, string $organizationId): array
    {
        $payload = (array) ($operation['payload'] ?? []);
        $id = static fn (string $key): ?string => is_string($payload[$key] ?? null) && strlen($payload[$key]) === 26 ? $payload[$key] : null;
        $inOrder = static fn (Builder $query) => $query->where('organization_id', $organizationId);
        $found = [];
        $add = static function (string $type, mixed $value) use (&$found): void {
            if (is_string($value) && $value !== '') {
                $found[$type.':'.$value] = [$type, $value];
            }
        };

        if (($tour = $id('tourId')) !== null) {
            $add(MorphMap::TOUR, Tour::where('organization_id', $organizationId)->whereKey($tour)->value('id'));
        }
        if (($stop = $id('stopId')) !== null) {
            $add(MorphMap::TOUR, TourStop::whereKey($stop)->whereHas('tour', $inOrder)->value('tour_id'));
        }
        if (($service = $id('orderServiceId')) !== null) {
            $add(MorphMap::ORDER_SERVICE, OrderService::whereKey($service)->whereHas('order', $inOrder)->value('id'));
        }
        if (($line = $id('servicePackageId')) !== null && ($row = OrderServicePackage::whereKey($line)->whereHas('orderService.order', $inOrder)->first(['id', 'package_id', 'order_service_id'])) !== null) {
            $add(MorphMap::ORDER_SERVICE_PACKAGE, $row->id);
            $add(MorphMap::ORDER_SERVICE, $row->order_service_id);
            $add(MorphMap::PACKAGE, $row->package_id);
        }
        if (($package = $id('packageId')) !== null) {
            $add(MorphMap::PACKAGE, Package::whereKey($package)->whereHas('order', $inOrder)->value('id'));
        }
        if (is_string($payload['packageBarcode'] ?? null) && trim($payload['packageBarcode']) !== '') {
            // Un code-barres peut désigner plusieurs colis de l'organisation : on les garde tous, mieux vaut trop protéger.
            Package::where('barcode', trim($payload['packageBarcode']))->whereHas('order', $inOrder)->limit(20)->pluck('id')->each(static fn (string $packageId) => $add(MorphMap::PACKAGE, $packageId));
        }
        if (($reception = $id('receptionId')) !== null) {
            $add(MorphMap::RECEPTION, Reception::where('organization_id', $organizationId)->whereKey($reception)->value('id'));
        }
        if (($seen = $id('receptionPackageId')) !== null && ($row = ReceptionPackage::whereKey($seen)->whereHas('reception', $inOrder)->first(['reception_id', 'package_id'])) !== null) {
            $add(MorphMap::RECEPTION, $row->reception_id);
            $add(MorphMap::PACKAGE, $row->package_id);
        }

        return array_values($found);
    }
}
