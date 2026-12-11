<?php

declare(strict_types=1);

namespace App\Modules\Receptions\Actions;

use App\Modules\Orders\Models\Order;
use App\Modules\Receptions\Models\Reception;
use App\Modules\Receptions\Models\ReceptionPackage;
use App\Modules\Receptions\Services\ReceptionMembership;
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

        $this->guardSameNumber($order, $number, $index);

        // Lecture simple puis création tolérante : deux imports concurrents du
        // même numéro se rejoignent sur l'index unique, sans verrou tenu le
        // temps d'un fichier entier.
        $reception = Reception::createOrFirst(
            ['organization_id' => $order->organization_id, 'customer_id' => $order->customer_id, 'external_number' => $number],
            ['depot_id' => $order->depot_id, 'status' => 'expected'],
        );

        if ($reception->depot_id !== $order->depot_id) {
            $this->fail($index, "La réception {$number} est attendue dans un autre dépôt.");
        }

        if (in_array($reception->status, CheckReceptionPackage::CLOSED, true)) {
            $this->fail($index, "La réception {$number} est clôturée : elle n’accepte plus de colis.");
        }

        foreach ($order->packages()->pluck('id') as $packageId) {
            ReceptionPackage::firstOrCreate(['reception_id' => $reception->id, 'package_id' => $packageId]);
        }

        ReceptionMembership::touchAfterCommit([$reception->id]);

        return $reception;
    }

    /**
     * Le ré-import remplace les colis : refusé dès qu'un colis de la commande a
     * été constaté ou qu'une de ses réceptions est clôturée (verrous dans
     * l'ordre du constat, voir `ReceptionMembership`).
     */
    public function guardReplaceable(Order $order, int $index): void
    {
        app(ReceptionMembership::class)->holdForReplacement($order, "orders.{$index}.externalReference");
    }

    /** Une commande déjà annoncée dans une réception n'en change pas par ré-import. */
    private function guardSameNumber(Order $order, string $number, int $index): void
    {
        $current = Reception::whereHas('packages', static fn ($links) => $links->whereIn('package_id', $order->packages()->select('id')))
            ->where('external_number', '!=', $number)->value('external_number');

        if ($current !== null) {
            $this->fail($index, "Cette commande est annoncée dans la réception {$current} : son numéro de réception ne change pas par import.");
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
