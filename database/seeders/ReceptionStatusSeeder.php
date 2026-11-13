<?php

declare(strict_types=1);

namespace Database\Seeders;

use App\Modules\Statuses\Models\Status;
use App\Modules\Statuses\Models\StatusTransition;
use App\Shared\Database\MorphMap;
use Illuminate\Database\Seeder;

/**
 * Référentiels des réceptions (approuvés avec la conception mobile).
 *
 * Comme `StatusSeeder` : une ligne existante n'est jamais réécrite — libellé
 * et rang se règlent à l'écran. Les transitions de la réception suivent son
 * cycle : attendue → en cours → partielle ou clôturée, et la réouverture
 * ramène en cours. Le constat d'un colis n'a que deux états, sans transition
 * manuelle : il est posé par l'Action de constat.
 */
class ReceptionStatusSeeder extends Seeder
{
    /** @var array<string, array<string, string>> */
    private const array CODES = [
        MorphMap::RECEPTION => [
            'expected' => 'Attendue',
            'in_progress' => 'En cours',
            'partial' => 'Clôturée partiellement',
            'closed' => 'Clôturée',
        ],
        MorphMap::RECEPTION_PACKAGE => [
            'pending' => 'À constater',
            'checked' => 'Constaté',
        ],
    ];

    /** @var array<string, list<string>> */
    private const array RECEPTION_LIFECYCLE = [
        // Une réception peut se clôturer sans constat : partielle (rien
        // n'est arrivé) ou complète (aucun colis attendu).
        'expected' => ['in_progress', 'partial', 'closed'],
        'in_progress' => ['partial', 'closed'],
        'partial' => ['in_progress'],
        'closed' => ['in_progress'],
    ];

    public function run(): void
    {
        foreach (self::CODES as $source => $codes) {
            $rank = 0;

            foreach ($codes as $code => $label) {
                $rank++;
                Status::firstOrCreate(
                    ['source' => $source, 'code' => $code],
                    ['status' => $rank, 'label' => $label, 'position' => $rank * 10],
                );
            }
        }

        $statuses = Status::where('source', MorphMap::RECEPTION)->get()->keyBy('code');

        foreach (self::RECEPTION_LIFECYCLE as $from => $targets) {
            foreach ($targets as $to) {
                StatusTransition::firstOrCreate(
                    ['from_status_id' => $statuses[$from]->id, 'to_status_id' => $statuses[$to]->id],
                    ['is_manual' => true],
                );
            }
        }

        $this->seedExceptions();
    }

    /**
     * Exceptions « colis inconnu » : codes et libellés lus en configuration
     * (`receptions.exceptions`). Une exception ouverte se traite ou se rejette, une fois.
     */
    private function seedExceptions(): void
    {
        $codes = (array) config('receptions.exceptions.statuses');
        $labels = (array) config('receptions.exceptions.status_labels');
        $rank = 0;

        foreach ($codes as $role => $code) {
            $rank++;
            Status::firstOrCreate(
                ['source' => MorphMap::RECEPTION_EXCEPTION, 'code' => $code],
                ['status' => $rank, 'label' => $labels[$role] ?? $code, 'position' => $rank * 10],
            );
        }

        $statuses = Status::where('source', MorphMap::RECEPTION_EXCEPTION)->get()->keyBy('code');

        foreach (['resolved', 'rejected'] as $role) {
            StatusTransition::firstOrCreate(
                ['from_status_id' => $statuses[$codes['open']]->id, 'to_status_id' => $statuses[$codes[$role]]->id],
                ['is_manual' => true],
            );
        }
    }
}
