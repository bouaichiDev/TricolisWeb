<?php

declare(strict_types=1);

namespace Database\Seeders;

use App\Shared\Database\MorphMap;
use Database\Seeders\Concerns\SeedsStatusCodes;
use Illuminate\Database\Seeder;

/**
 * Statuts des ressources : fournisseurs, personnes, véhicules, équipes,
 * remorques et engins de manutention. Appelé par `StatusSeeder`.
 *
 * Les ressources n'ont pas de cycle de vie : elles servent ou ne servent plus.
 * `active` et `inactive` sont les codes que le projet emploie déjà partout ;
 * aucun autre n'est inventé, un administrateur en ajoute depuis l'écran des
 * statuts.
 *
 * Deux exceptions, tirées du domaine lui-même : un véhicule (une remorque, un
 * engin) peut être en maintenance et un fournisseur bloqué. Ces codes n'ont
 * pas été devinés, ils sont déjà employés par la suite de tests — les omettre
 * aurait fait refuser une écriture que le projet pratique.
 *
 * Sans ce seeder, la création d'une remorque, d'une équipe ou d'un engin est
 * refusée (422 « Le statut … n'est pas défini ») : à rejouer au déploiement
 * (docs/deploiement/ressources.md). N'ajoute que ce qui manque.
 */
class ResourceStatusSeeder extends Seeder
{
    use SeedsStatusCodes;

    /** @var array<string, array<string, string>> */
    private const array CODES = [
        MorphMap::PROVIDER => ['active' => 'Actif', 'inactive' => 'Inactif', 'blocked' => 'Bloqué'],
        MorphMap::DRIVER => ['active' => 'Actif', 'inactive' => 'Inactif'],
        MorphMap::VEHICLE => ['active' => 'Actif', 'inactive' => 'Inactif', 'maintenance' => 'En maintenance'],
        MorphMap::TEAM => ['active' => 'Actif', 'inactive' => 'Inactif'],
        MorphMap::TRAILER => ['active' => 'Actif', 'inactive' => 'Inactif', 'maintenance' => 'En maintenance'],
        MorphMap::HANDLING_EQUIPMENT => ['active' => 'Actif', 'inactive' => 'Inactif', 'maintenance' => 'En maintenance'],
    ];

    public function run(): void
    {
        foreach (self::CODES as $source => $codes) {
            $this->seedCodes($source, $codes);
        }
    }
}
