<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync;

use App\Modules\PackageAnomalies\Support\AnomalyCodes;
use App\Modules\Receptions\Models\Reception;
use App\Modules\Receptions\Models\ReceptionPackage;

/**
 * La forme des réceptions et de leurs colis côté application : la même au
 * téléchargement, dans les changements, dans la réponse d'une opération et
 * dans l'état serveur d'un conflit — l'appareil remplace sa ligne telle quelle.
 * Chaque colis porte sa commande (`order`) : le dépôt regroupe et filtre par commande ;
 * et son anomalie non résolue (`anomaly`), celle qu'ouvre un constat « endommagé » par exemple.
 * Lue quand la ligne est servie : résolue plus tard, elle disparaît au prochain service de la ligne.
 */
final class ReceptionRows
{
    /** Ce qu'un colis de réception lit : son colis, le numéro de sa commande, son anomalie non résolue. */
    public const array PACKAGE_RELATIONS = [
        'package:id,barcode,reference,description,order_id', 'package.order:id,order_number',
        'package.currentAnomaly:id,package_id,anomaly_type,status,opened_at', 'package.activeBarcodes:id,package_id,code',
    ];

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
        $anomaly = $link->package?->currentAnomaly;

        return [
            'id' => $link->id, 'receptionId' => $link->reception_id, 'packageId' => $link->package_id, 'barcode' => $link->package?->barcode,
            'aliases' => $link->package?->aliasCodes() ?? [],
            'reference' => $link->package?->reference, 'description' => $link->package?->description,
            'order' => $order === null ? null : ['id' => $order->id, 'number' => $order->order_number], 'presence' => $link->presence->value,
            'condition' => $link->condition->value, 'status' => $link->status, 'comment' => $link->comment,
            'checkedAt' => $link->checked_at?->toIso8601String(), 'version' => $link->version, 'updatedAt' => $link->updated_at?->toIso8601String(),
            'anomaly' => $anomaly === null ? null : [
                'id' => $anomaly->id, 'type' => $anomaly->anomaly_type, 'label' => AnomalyCodes::typeLabel($anomaly->anomaly_type), 'status' => $anomaly->status,
            ],
        ];
    }
}
