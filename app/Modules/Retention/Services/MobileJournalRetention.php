<?php

declare(strict_types=1);

namespace App\Modules\Retention\Services;

use App\Modules\Mobile\Models\MobileOperation;
use App\Shared\Database\MorphMap;
use Closure;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Le journal `mobile_operations`, en deux temps :
 *
 * - **réduire** (`minimize_after_days`) : la réponse ne garde que l'accusé (`minimized()`), le rejeu reste cohérent ;
 * - **supprimer** (`delete_after_days`) : une date d'appareil en avance ne doit pas écourter la protection, la ligne
 *   part quand sa réception **et** son heure d'appareil ont passé le délai (`OperationAge` refuse ce qui arriverait ensuite).
 *
 * Reprenable sans état : la condition elle-même dit ce qui reste à faire. Une tranche à la fois, par clé, sans
 * transaction englobante : aucun verrou ne dure. `conflict`, et ce que protège `RetentionGuard`, ne bougent pas. Une ligne d'avant les
 * références (`mobile_operation_references`) n'est jugée que sur sa cible.
 */
final readonly class MobileJournalRetention
{
    public function __construct(private RetentionPolicy $policy, private RetentionGuard $guard) {}

    /**
     * @return array{done: int, protected: int}
     */
    public function minimize(string $organizationId, bool $dryRun): array
    {
        // Ce qui a passé le délai de suppression relève de `delete()` : pas compté deux fois, même en simulation.
        $before = $this->policy->deleteBefore();
        $query = $this->eligible($organizationId, $this->policy->minimizeBefore())->whereRaw("JSON_EXTRACT(response, '$.minimized') IS NULL")
            ->where(static fn (Builder $at) => $at->where('received_at', '>=', $before)->orWhere('occurred_at_device', '>=', $before));

        return $this->walk($query, $organizationId, static function (Collection $rows) use ($dryRun): void {
            if (! $dryRun) {
                $rows->each(static fn (MobileOperation $row): int => MobileOperation::whereKey($row->id)->update(['response' => json_encode(self::minimized((array) $row->response), JSON_UNESCAPED_UNICODE)]));
            }
        });
    }

    /**
     * @return array{done: int, protected: int}
     */
    public function delete(string $organizationId, bool $dryRun): array
    {
        $before = $this->policy->deleteBefore();
        $query = $this->eligible($organizationId, $before)->where(static fn (Builder $at) => $at->whereNull('occurred_at_device')->orWhere('occurred_at_device', '<', $before));

        return $this->walk($query, $organizationId, static function (Collection $rows) use ($dryRun): void {
            if (! $dryRun) {
                MobileOperation::whereKey($rows->pluck('id')->all())->delete();
            }
        });
    }

    /**
     * L'accusé réduit : de quoi rejouer le même résultat, ni données servies, ni état, ni erreurs. `data` reste, vide,
     * pour une opération acceptée : l'application lit toujours cette clé.
     *
     * @param  array<string, mixed>  $response
     * @return array<string, mixed>
     */
    public static function minimized(array $response): array
    {
        $kept = array_intersect_key($response, array_flip(['operationId', 'result', 'code', 'message', 'version']));

        return [...$kept, ...(array_key_exists('data', $response) ? ['data' => []] : []), 'minimized' => true];
    }

    /**
     * @return Builder<MobileOperation>
     */
    private function eligible(string $organizationId, mixed $before): Builder
    {
        return MobileOperation::where('organization_id', $organizationId)->where('received_at', '<', $before)
            ->whereNotIn('result', $this->policy->protectedResults());
    }

    /**
     * @param  Builder<MobileOperation>  $query
     * @param  Closure(Collection<int, MobileOperation>): void  $apply
     * @return array{done: int, protected: int}
     */
    private function walk(Builder $query, string $organizationId, Closure $apply): array
    {
        $counts = ['done' => 0, 'protected' => 0];
        $last = '';

        do {
            $rows = (clone $query)->where('id', '>', $last)->orderBy('id')->limit($this->policy->chunk())->get();
            if ($rows->isEmpty()) {
                break;
            }
            $last = (string) $rows->last()->id;
            $free = $this->withoutShielded($rows, $organizationId);
            $counts['protected'] += $rows->count() - $free->count();
            $counts['done'] += $free->count();
            if ($free->isNotEmpty()) {
                $apply($free);
            }
        } while ($rows->count() === $this->policy->chunk());

        return $counts;
    }

    /**
     * @param  Collection<int, MobileOperation>  $rows
     * @return Collection<int, MobileOperation>
     */
    private function withoutShielded(Collection $rows, string $organizationId): Collection
    {
        // Ce que le serveur a résolu d'abord (`OperationReferences`) : la cible de la ligne n'est que ce qu'a dit l'appareil.
        $resolved = DB::table('mobile_operation_references')->whereIn('mobile_operation_id', $rows->pluck('id'))->get()->groupBy('mobile_operation_id');
        $referencesOf = static fn (MobileOperation $row): array => array_filter([
            [$row->target_type, $row->target_id], [MorphMap::MOBILE_OPERATION, $row->id], [MorphMap::USER, $row->user_id],
            ...$resolved->get($row->id, collect())->map(static fn (object $reference): array => [$reference->entity_type, $reference->entity_id])->all(),
        ], static fn (array $reference): bool => $reference[0] !== null && $reference[1] !== null);
        $shielded = $this->guard->shielded($organizationId, $rows->flatMap($referencesOf)->groupBy(0)->map(static fn (Collection $group): array => $group->pluck(1)->all())->all());

        return $rows->reject(static fn (MobileOperation $row): bool => collect($referencesOf($row))->contains(static fn (array $reference): bool => isset($shielded[$reference[0].':'.$reference[1]])))->values();
    }
}
