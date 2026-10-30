<?php

declare(strict_types=1);

namespace App\Modules\Receptions\Services;

use App\Modules\Orders\Models\Order;
use App\Modules\Receptions\Actions\CheckReceptionPackage;
use App\Modules\Receptions\Models\Reception;
use App\Modules\Receptions\Models\ReceptionPackage;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Les réceptions d'une commande, quand son contenu va être remplacé.
 *
 * Remplacer le contenu supprime les colis, et leurs liens de réception en
 * cascade. Deux règles l'encadrent, sur **tous** les chemins (import,
 * portail client) :
 *
 * - un colis déjà constaté, ou une réception clôturée, interdit le
 *   remplacement : un constat ne disparaît jamais en silence ;
 * - sinon, les réceptions de la commande sont retenues et ses nouveaux colis
 *   y sont rattachés : la commande ne sort pas de sa réception.
 *
 * Verrous dans l'ordre du constat — réceptions (triées) puis liens — pour ne
 * jamais croiser un agent qui constate au même moment.
 */
final class ReceptionMembership
{
    /**
     * Verrouille et vérifie ; rend les réceptions à reprendre après remplacement.
     *
     * @return list<string>
     */
    public function holdForReplacement(Order $order, string $field = 'externalReference'): array
    {
        $packages = $order->packages()->select('id');
        $receptionIds = ReceptionPackage::whereIn('package_id', $packages)->distinct()->orderBy('reception_id')->pluck('reception_id')->all();

        if ($receptionIds === []) {
            return [];
        }

        $receptions = Reception::whereKey($receptionIds)->orderBy('id')->lockForUpdate()->get();
        $checked = ReceptionPackage::whereIn('package_id', $packages)->orderBy('id')->lockForUpdate()->get()
            ->contains(static fn (ReceptionPackage $link): bool => $link->status === 'checked');
        $closed = $receptions->contains(static fn (Reception $reception): bool => in_array($reception->status, CheckReceptionPackage::CLOSED, true));

        if ($checked || $closed) {
            throw ValidationException::withMessages([$field => [
                "La commande {$order->order_number} a des colis déjà constatés ou une réception clôturée : son contenu ne peut plus être remplacé.",
            ]]);
        }

        return $receptions->pluck('id')->all();
    }

    /**
     * @param  list<string>  $receptionIds
     */
    public function relink(Order $order, array $receptionIds): void
    {
        foreach ($receptionIds as $receptionId) {
            foreach ($order->packages()->pluck('id') as $packageId) {
                ReceptionPackage::firstOrCreate(['reception_id' => $receptionId, 'package_id' => $packageId]);
            }
        }

        self::touchAfterCommit($receptionIds);
    }

    /**
     * Date les réceptions écrites dans une longue transaction (un import de
     * fichier) au moment où elle est validée : écrites à T0 et visibles à
     * T0 + 40 s, elles passeraient sinon sous le curseur d'un appareil qui a
     * synchronisé entre-temps. La réception porte la liste complète de ses
     * colis dans les changements : la toucher suffit, liens retirés compris.
     *
     * @param  list<string>  $receptionIds
     */
    public static function touchAfterCommit(array $receptionIds): void
    {
        if ($receptionIds !== []) {
            DB::afterCommit(static fn () => Reception::whereKey($receptionIds)->update(['updated_at' => now()]));
        }
    }

    /** Une commande annoncée en réception ne se supprime plus : ses liens (et constats) disparaîtraient. */
    public function blocksDeletion(Order $order): bool
    {
        return ReceptionPackage::whereIn('package_id', $order->packages()->select('id'))->exists();
    }
}
