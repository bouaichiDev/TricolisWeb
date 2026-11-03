<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Services;

use App\Modules\Mobile\Sync\OperationResult;
use Illuminate\Support\Facades\DB;

/**
 * Ce que dit le journal `mobile_operations` de la synchronisation sur une période,
 * d'après la date de réception : volumes et taux par type, délai entre le geste
 * sur l'appareil et sa réception, échecs par appareil. Lu sans `response` : ni
 * réponse, ni contenu, ni nom ; un appareil n'y est qu'un identifiant.
 *
 * Un `retry` n'est jamais enregistré : il n'apparaît pas ici. Une heure d'appareil
 * inconnue ou invraisemblable n'entre pas dans les délais ; un délai négatif dit une
 * horloge en avance, il est gardé tel quel.
 */
final class MobileSyncReport
{
    /**
     * @return array{days: int, total: int, types: list<array<string, mixed>>, devices: list<array<string, mixed>>}
     */
    public function build(int $days): array
    {
        $types = [];
        $devices = [];
        $rows = DB::table('mobile_operations')->where('received_at', '>=', now()->subDays($days))
            ->selectRaw('type, result, device_id, TIMESTAMPDIFF(SECOND, occurred_at_device, received_at) AS delay')->cursor();

        foreach ($rows as $row) {
            $types[$row->type]['results'][$row->result] = ($types[$row->type]['results'][$row->result] ?? 0) + 1;
            if ($row->delay !== null) {
                $types[$row->type]['delays'][] = (int) $row->delay;
            }
            $devices[$row->device_id][$row->result] = ($devices[$row->device_id][$row->result] ?? 0) + 1;
        }
        ksort($types);
        $lines = array_map(self::typeLine(...), array_keys($types), $types);

        return ['days' => $days, 'total' => array_sum(array_column($lines, 'total')), 'types' => $lines, 'devices' => self::deviceLines($devices)];
    }

    /**
     * @param  array{results: array<string, int>, delays?: list<int>}  $data
     * @return array<string, mixed>
     */
    private static function typeLine(string $type, array $data): array
    {
        $total = array_sum($data['results']);
        $delays = $data['delays'] ?? [];
        sort($delays);
        $count = static fn (string $result): int => $data['results'][$result] ?? 0;
        $rate = static fn (string $result): float => round($count($result) * 100 / $total, 1);

        return [
            'type' => $type, 'total' => $total,
            'accepted' => $count(OperationResult::ACCEPTED), 'rejected' => $count(OperationResult::REJECTED), 'conflict' => $count(OperationResult::CONFLICT),
            'acceptedRate' => $rate(OperationResult::ACCEPTED), 'rejectedRate' => $rate(OperationResult::REJECTED), 'conflictRate' => $rate(OperationResult::CONFLICT),
            'p50Seconds' => self::percentile($delays, 50), 'p95Seconds' => self::percentile($delays, 95),
        ];
    }

    /**
     * Rang le plus proche, sur des valeurs triées.
     *
     * @param  list<int>  $sorted
     */
    private static function percentile(array $sorted, int $percent): ?int
    {
        return $sorted === [] ? null : $sorted[(int) ceil($percent / 100 * count($sorted)) - 1];
    }

    /**
     * @param  array<string, array<string, int>>  $devices
     * @return list<array<string, mixed>>
     */
    private static function deviceLines(array $devices): array
    {
        $lines = [];
        foreach ($devices as $device => $results) {
            $rejected = $results[OperationResult::REJECTED] ?? 0;
            $conflict = $results[OperationResult::CONFLICT] ?? 0;
            if ($rejected + $conflict > 0) {
                $lines[] = ['device' => $device, 'total' => array_sum($results), 'failures' => $rejected + $conflict, 'rejected' => $rejected, 'conflict' => $conflict];
            }
        }
        usort($lines, static fn (array $a, array $b): int => [$b['failures'], $a['device']] <=> [$a['failures'], $b['device']]);

        return $lines;
    }
}
