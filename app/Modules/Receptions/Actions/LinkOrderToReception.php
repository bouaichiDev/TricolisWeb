<?php

declare(strict_types=1);

namespace App\Modules\Receptions\Actions;

use App\Modules\Orders\Models\Order;
use App\Modules\Receptions\Models\Reception;
use App\Modules\Receptions\Models\ReceptionPackage;
use Illuminate\Validation\ValidationException;

/**
 * Rattache les colis d'une commande importée à sa réception.
 *
 * C'est le seul endroit où naissent réceptions et liens colis : l'import, qui
 * crée déjà commande et colis. Sans numéro de réception, ou sans dépôt sur la
 * commande, rien n'est créé — on n'invente pas où le colis arrivera. Une
 * réception est propre à un client (`IKEA-45879` ≠ `SCHMIDT-45879`) et à un
 * dépôt ; clôturée, elle n'accepte plus de colis.
 *
 * Appelée dans la transaction de l'import.
 */
final readonly class LinkOrderToReception
{
    public const int MAX_NUMBER = 64;

    public function execute(Order $order, mixed $receptionNumber, int $index): ?Reception
    {
        $number = $this->number($receptionNumber, $index);

        if ($number === null || $order->depot_id === null) {
            return null;
        }

        $reception = Reception::where('organization_id', $order->organization_id)
            ->where('customer_id', $order->customer_id)
            ->where('external_number', $number)
            ->lockForUpdate()
            ->first()
            ?? Reception::create([
                'organization_id' => $order->organization_id, 'customer_id' => $order->customer_id, 'depot_id' => $order->depot_id,
                'external_number' => $number, 'status' => 'expected',
            ]);

        if ($reception->depot_id !== $order->depot_id) {
            $this->fail($index, "La réception {$number} est attendue dans un autre dépôt.");
        }

        if (in_array($reception->status, ['closed', 'partial'], true)) {
            $this->fail($index, "La réception {$number} est clôturée : elle n’accepte plus de colis.");
        }

        foreach ($order->packages()->pluck('id') as $packageId) {
            ReceptionPackage::firstOrCreate(['reception_id' => $reception->id, 'package_id' => $packageId]);
        }

        return $reception;
    }

    /**
     * Le ré-import remplace les colis : refusé dès qu'un colis de la commande a
     * été constaté, pour ne jamais effacer un constat en silence.
     */
    public function guardReplaceable(Order $order, int $index): void
    {
        $checked = ReceptionPackage::whereIn('package_id', $order->packages()->select('id'))->where('status', 'checked')->exists();

        if ($checked) {
            throw ValidationException::withMessages(["orders.{$index}.externalReference" => [
                "La commande {$order->order_number} a des colis déjà constatés en réception : la mise à jour est refusée.",
            ]]);
        }
    }

    private function number(mixed $value, int $index): ?string
    {
        if ($value === null || $value === '') {
            return null;
        }

        $number = is_scalar($value) ? trim((string) $value) : '';

        if ($number === '' || mb_strlen($number) > self::MAX_NUMBER) {
            throw ValidationException::withMessages(["orders.{$index}.receptionNumber" => [
                'Le numéro de réception doit être un texte de '.self::MAX_NUMBER.' caractères au plus.',
            ]]);
        }

        return $number;
    }

    private function fail(int $index, string $message): never
    {
        throw ValidationException::withMessages(["orders.{$index}.receptionNumber" => [$message]]);
    }
}
