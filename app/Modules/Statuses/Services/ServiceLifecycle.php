<?php

declare(strict_types=1);

namespace App\Modules\Statuses\Services;

use App\Modules\Statuses\Models\Status;
use App\Modules\Statuses\Models\StatusTransition;
use App\Shared\Database\MorphMap;
use Illuminate\Support\Facades\DB;

/**
 * Le cycle de vie des services exécutés par le chauffeur, tel que validé
 * (`mobile.driver.service_lifecycle`) : transitions entre codes **existants**
 * du référentiel `order_service`, et issues qui exigent un motif. Ce service
 * ne fait qu'ajouter ce qui manque — il ne retire ni ne réécrit une décision
 * prise à l'écran des statuts —, ce qui le rend rejouable.
 */
final class ServiceLifecycle
{
    /**
     * Ce qu'il faudrait créer ou marquer, et les codes inconnus du référentiel.
     *
     * @return array{unknown: list<string>, transitions: list<array{from: string, to: string, exists: bool}>, reasons: list<array{code: string, required: bool}>}
     */
    public function plan(): array
    {
        /** @var array<string, list<string>> $proposal */
        $proposal = (array) config('mobile.driver.service_lifecycle');
        $reasons = array_values((array) config('mobile.driver.service_reasons'));
        $statuses = Status::where('source', MorphMap::ORDER_SERVICE)->get()->keyBy('code');
        $codes = collect($proposal)->flatMap(static fn (array $targets, string $from): array => [$from, ...$targets])->merge($reasons)->unique();

        $transitions = [];
        foreach ($proposal as $from => $targets) {
            foreach ($targets as $to) {
                $transitions[] = ['from' => $from, 'to' => $to, 'exists' => $statuses->has($from) && $statuses->has($to)
                    && StatusTransition::where('from_status_id', $statuses[$from]->id)->where('to_status_id', $statuses[$to]->id)->exists()];
            }
        }

        return [
            'unknown' => $codes->reject(static fn (string $code): bool => $statuses->has($code))->values()->all(),
            'transitions' => $transitions,
            'reasons' => array_map(static fn (string $code): array => ['code' => $code, 'required' => (bool) $statuses->get($code)?->requires_reason], $reasons),
        ];
    }

    /**
     * Crée les transitions manquantes et pose « motif exigé » sur les issues
     * prévues. Rend le nombre de changements ; ne fait rien si un code manque.
     */
    public function apply(): int
    {
        $plan = $this->plan();
        if ($plan['unknown'] !== []) {
            return 0;
        }
        $statuses = Status::where('source', MorphMap::ORDER_SERVICE)->get()->keyBy('code');

        return DB::transaction(static function () use ($plan, $statuses): int {
            $changes = 0;
            foreach ($plan['transitions'] as $edge) {
                if (! $edge['exists']) {
                    StatusTransition::firstOrCreate(['from_status_id' => $statuses[$edge['from']]->id, 'to_status_id' => $statuses[$edge['to']]->id], ['is_manual' => true]);
                    $changes++;
                }
            }
            foreach ($plan['reasons'] as $reason) {
                if (! $reason['required']) {
                    $statuses[$reason['code']]->forceFill(['requires_reason' => true])->save();
                    $changes++;
                }
            }

            return $changes;
        });
    }
}
