<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync;

use App\Modules\Receptions\Models\Reception;
use App\Modules\Receptions\Models\ReceptionPackage;

/**
 * La forme des réceptions et de leurs colis côté application : la même au
 * téléchargement, dans les changements, dans la réponse d'une opération et
 * dans l'état serveur d'un conflit — l'appareil remplace sa ligne telle quelle.
 * Chaque colis porte sa commande (`order`) : le dépôt regroupe et filtre par commande.
 */
final class ReceptionRows
{
    /** Ce qu'un colis de réception lit : son colis et le numéro de sa commande. */
    public const array PACKAGE_RELATIONS = ['package:id,barcode,reference,description,order_id', 'package.order:id,order_number'];

    /**
     * @return array<string, mixed>
     */
    public static function reception(Reception $reception): array
    {
        return [
            'id' => $reception->id, 'externalNumber' => $reception->external_number, 'displayNumber' => $reception->displayNumber(),
            'status' => $reception->status, 'customer' => ['code' => $reception->customer?->code, 'name' => $reception->customer?->name],
            'depotId' => $reception->depot_id, 'expectedAt' => $reception->expected_at?->toIso8601String(),
            'closedAt' => $reception->closed_at?->toIso8601String(), 'version' => $reception->version,
            'updatedAt' => $reception->updated_at?->toIso8601String(),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public static function package(ReceptionPackage $link): array
    {
        $link->loadMissing(self::PACKAGE_RELATIONS);
        $order = $link->package?->order;

        return [
            'id' => $link->id, 'receptionId' => $link->reception_id, 'packageId' => $link->package_id, 'barcode' => $link->package?->barcode,
            'reference' => $link->package?->reference, 'description' => $link->package?->description,
            'order' => $order === null ? null : ['id' => $order->id, 'number' => $order->order_number], 'presence' => $link->presence->value,
            'condition' => $link->condition->value, 'status' => $link->status, 'comment' => $link->comment,
            'checkedAt' => $link->checked_at?->toIso8601String(), 'version' => $link->version, 'updatedAt' => $link->updated_at?->toIso8601String(),
        ];
    }
}
