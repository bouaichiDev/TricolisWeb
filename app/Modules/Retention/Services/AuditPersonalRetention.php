<?php

declare(strict_types=1);

namespace App\Modules\Retention\Services;

use App\Modules\Audit\Models\AuditLog;
use App\Shared\Database\MorphMap;
use Illuminate\Support\Arr;
use Illuminate\Support\Collection;

/**
 * Retire de l'audit les seuls champs personnels listés en configuration, passé `audit_personal_after_days`.
 *
 * L'audit n'a ni chaînage ni déclencheur : `WriteAuditLog` reste le seul chemin qui y **ajoute**, et cette classe la
 * seule à y réécrire, et seulement ces champs. Restent : action, entité, acteur, date, résultat, et le marqueur
 * `anonymizedAt`, qui rend le passage reprenable et sans second effet. Une entrée sans aucun de ces champs reçoit aussi le
 * marqueur : elle n'est plus relue chaque jour.
 */
final readonly class AuditPersonalRetention
{
    public const string MASK = '[anonymisé]';

    public function __construct(private RetentionPolicy $policy, private RetentionGuard $guard) {}

    /**
     * @return array{done: int, protected: int}
     */
    public function run(string $organizationId, bool $dryRun): array
    {
        $fields = $this->policy->auditFields();
        $counts = ['done' => 0, 'protected' => 0];
        $last = '';

        do {
            $rows = AuditLog::where('organization_id', $organizationId)->whereIn('action', array_keys($fields))
                ->where('created_at', '<', $this->policy->anonymizeBefore())->whereRaw("JSON_EXTRACT(new_values, '$.anonymizedAt') IS NULL")
                ->where('id', '>', $last)->orderBy('id')->limit($this->policy->chunk())->get();
            if ($rows->isEmpty()) {
                break;
            }
            $last = (string) $rows->last()->id;
            $shielded = $this->guard->shielded($organizationId, $this->references($rows));

            foreach ($rows as $row) {
                if ($this->isShielded($row, $shielded)) {
                    $counts['protected']++;

                    continue;
                }
                $counts['done']++;
                if (! $dryRun) {
                    $this->anonymize($row, (array) $fields[$row->action]);
                }
            }
        } while ($rows->count() === $this->policy->chunk());

        return $counts;
    }

    /**
     * @param  list<string>  $fields
     */
    private function anonymize(AuditLog $row, array $fields): void
    {
        $values = ['old_values' => (array) $row->old_values, 'new_values' => (array) $row->new_values];
        $changes = [];

        foreach ($fields as $field) {
            if ($field === 'ip_address') {
                $changes['ip_address'] = null;
            } elseif (Arr::has($values, $field)) {
                Arr::set($values, $field, self::MASK);
            }
        }
        $values['new_values']['anonymizedAt'] = now()->toIso8601String();

        AuditLog::whereKey($row->id)->update([
            ...$changes, 'new_values' => json_encode($values['new_values'], JSON_UNESCAPED_UNICODE),
            ...($row->old_values === null ? [] : ['old_values' => json_encode($values['old_values'], JSON_UNESCAPED_UNICODE)]),
        ]);
    }

    /**
     * @param  Collection<int, AuditLog>  $rows
     * @return array<string, list<string>>
     */
    private function references(Collection $rows): array
    {
        return $rows->flatMap(self::referencesOf(...))->groupBy(0)->map(static fn (Collection $group): array => $group->pluck(1)->all())->all();
    }

    /**
     * L'entité, l'acteur, et ce que dit l'entrée : sa cible (`target`), sa tournée (`tourId`), ce que le serveur a résolu (`references`).
     *
     * @return list<array{0: string, 1: string}>
     */
    private static function referencesOf(AuditLog $row): array
    {
        $values = (array) $row->new_values;
        $target = (array) ($values['target'] ?? []);

        return array_values(array_filter([
            [$row->entity_type, $row->entity_id], [MorphMap::USER, $row->user_id], [MorphMap::TOUR, $values['tourId'] ?? null], [$target['type'] ?? null, $target['id'] ?? null],
            ...array_map(static fn (array $reference): array => [$reference['type'] ?? null, $reference['id'] ?? null], (array) ($values['references'] ?? [])),
        ], static fn (array $reference): bool => is_string($reference[0]) && is_string($reference[1])));
    }

    /**
     * @param  array<string, true>  $shielded
     */
    private function isShielded(AuditLog $row, array $shielded): bool
    {
        foreach (self::referencesOf($row) as [$type, $id]) {
            if (isset($shielded[$type.':'.$id])) {
                return true;
            }
        }

        return false;
    }
}
