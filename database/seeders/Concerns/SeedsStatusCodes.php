<?php

declare(strict_types=1);

namespace Database\Seeders\Concerns;

use App\Modules\Statuses\Models\Status;

/**
 * Sème des codes de statut libres (sans énumération) pour une entité, sans
 * jamais réécrire une ligne existante.
 */
trait SeedsStatusCodes
{
    /**
     * @param  array<string, string>  $codes  code => libellé
     */
    private function seedCodes(string $source, array $codes): void
    {
        $rank = 0;

        foreach ($codes as $code => $label) {
            $rank++;

            $status = Status::firstOrNew(['source' => $source, 'code' => $code]);

            // Une ligne existante n'est jamais reecrite : le libelle et le rang
            // se reglent depuis l'ecran, et rejouer le seeder ne doit pas
            // effacer ce qu'un administrateur a decide.
            if ($status->exists) {
                continue;
            }

            $status->fill([
                'status' => $rank,
                'label' => $label,
                'position' => $rank * 10,
            ])->save();
        }
    }
}
