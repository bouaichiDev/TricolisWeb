<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Dashboard;

use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

/**
 * Réceptions du dépôt (règles : docs/depot/palettes-emplacements-dashboard.md §2). Une requête agrégée par famille,
 * jamais une par réception ou par colis.
 */
final class ReceptionStats
{
    /** @return array<string, int> */
    public function compute(string $depotId, DashboardPeriod $period, string $today): array
    {
        [$from, $to] = $period->utc();
        $lines = fn (): Builder => DB::table('reception_packages as line')->join('receptions as reception', 'reception.id', '=', 'line.reception_id')
            ->where('reception.depot_id', $depotId);
        $inPeriod = fn (): Builder => $lines()->where('line.checked_at', '>=', $from)->where('line.checked_at', '<', $to);

        $receptions = DB::table('receptions')->where('depot_id', $depotId)->selectRaw(
            "sum(status = 'expected') as waiting, sum(status = 'in_progress') as in_progress,"
            .' sum(status in (?, ?) and closed_at >= ? and closed_at < ?) as finished,'
            ." sum(status in ('expected', 'in_progress') and expected_at is not null and expected_at < ?) as late",
            ['closed', 'partial', $from, $to, $today],
        )->first();
        $withGaps = DB::table('receptions as reception')->where('reception.depot_id', $depotId)->whereIn('reception.status', ['closed', 'partial'])
            ->where('reception.closed_at', '>=', $from)->where('reception.closed_at', '<', $to)
            ->where(fn (Builder $gap) => $gap->where('reception.status', 'partial')->orWhereExists(fn (Builder $line) => $line->from('reception_packages as line')
                ->whereColumn('line.reception_id', 'reception.id')->where(fn (Builder $bad) => $bad->where('line.presence', 'missing')->orWhereIn('line.condition', ['refused', 'damaged']))))
            ->count();
        $flows = $inPeriod()->selectRaw(
            "sum(line.presence = 'received' and line.`condition` <> 'refused') as received, sum(line.`condition` = 'refused') as refused, sum(line.presence = 'missing') as missing",
        )->first();
        $pending = $lines()->where('line.presence', 'expected')->selectRaw(
            "sum(reception.status = 'expected') as expected, sum(reception.status = 'in_progress') as to_check",
        )->first();
        $refusedOpen = $lines()->where('line.condition', 'refused')->whereIn('reception.status', ['expected', 'in_progress'])->count();

        return [
            'expectedPackages' => (int) $pending->expected, 'packagesToCheck' => (int) $pending->to_check,
            'waiting' => (int) $receptions->waiting, 'inProgress' => (int) $receptions->in_progress,
            'finished' => (int) $receptions->finished, 'withGaps' => $withGaps, 'late' => (int) $receptions->late,
            'receivedPackages' => (int) $flows->received, 'refusedPackages' => (int) $flows->refused, 'missingPackages' => (int) $flows->missing,
            'refusedInOpenReceptions' => $refusedOpen,
        ];
    }
}
