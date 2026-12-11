<?php

declare(strict_types=1);

namespace Database\Seeders;

use App\Modules\Statuses\Models\Status;
use App\Shared\Database\MorphMap;
use Illuminate\Database\Seeder;

/**
 * Le statut que reçoit une réclamation à sa création : `claims.status` n'a pas de valeur par défaut, et sans statut
 * par défaut le chauffeur voit sa réclamation refusée. Semé seulement si le référentiel est vide : dès qu'un statut
 * existe, le choix appartient à l'écran des statuts, et ce seeder n'y touche plus.
 */
class ClaimStatusSeeder extends Seeder
{
    public function run(): void
    {
        if (Status::where('source', MorphMap::CLAIM)->exists()) {
            return;
        }

        Status::create(['source' => MorphMap::CLAIM, 'code' => 'open', 'status' => 1, 'label' => 'Ouverte', 'active' => true, 'is_default' => true, 'position' => 10]);
    }
}
