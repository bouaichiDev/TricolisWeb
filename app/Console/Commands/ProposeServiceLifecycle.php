<?php

declare(strict_types=1);

namespace App\Console\Commands;

use App\Modules\Statuses\Models\Status;
use App\Modules\Statuses\Models\StatusTransition;
use App\Shared\Database\MorphMap;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

/**
 * Prépare le cycle de vie des services exécutés par le chauffeur, **à valider
 * avant activation**. La proposition (`mobile.driver.service_lifecycle`) ne
 * nomme que des codes existants du référentiel `order_service` ; la commande
 * la montre, et ne crée les transitions manquantes qu'avec `--apply`. Ensuite,
 * c'est l'écran des statuts qui fait foi : l'application ne lit que la base.
 */
class ProposeServiceLifecycle extends Command
{
    protected $signature = 'tricolis:service-lifecycle {--apply : Créer les transitions proposées (après validation)}';

    protected $description = 'Montre, puis crée sur demande, les transitions proposées pour les services du chauffeur';

    public function handle(): int
    {
        /** @var array<string, list<string>> $proposal */
        $proposal = (array) config('mobile.driver.service_lifecycle');
        $statuses = Status::where('source', MorphMap::ORDER_SERVICE)->get()->keyBy('code');
        $unknown = collect($proposal)->flatMap(static fn (array $targets, string $from): array => [$from, ...$targets])->unique()
            ->reject(static fn (string $code): bool => $statuses->has($code))->values();

        if ($unknown->isNotEmpty()) {
            $this->error('Codes absents du référentiel order_service : '.$unknown->implode(', ').'. Rien n’a été créé.');

            return self::FAILURE;
        }

        $missing = [];
        foreach ($proposal as $from => $targets) {
            foreach ($targets as $to) {
                $exists = StatusTransition::where('from_status_id', $statuses[$from]->id)->where('to_status_id', $statuses[$to]->id)->exists();
                $this->line(sprintf('%s → %s : %s', $from, $to, $exists ? 'déjà configurée' : 'à créer'));
                if (! $exists) {
                    $missing[] = [$statuses[$from]->id, $statuses[$to]->id];
                }
            }
        }

        if (! $this->option('apply')) {
            $this->info(count($missing).' transition(s) à créer. Rien n’a été créé : relancez avec --apply une fois la proposition validée.');

            return self::SUCCESS;
        }

        DB::transaction(static function () use ($missing): void {
            foreach ($missing as [$from, $to]) {
                StatusTransition::firstOrCreate(['from_status_id' => $from, 'to_status_id' => $to], ['is_manual' => true]);
            }
        });
        $this->info(count($missing).' transition(s) créée(s).');

        return self::SUCCESS;
    }
}
