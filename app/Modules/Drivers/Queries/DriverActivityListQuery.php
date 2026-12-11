<?php

declare(strict_types=1);

namespace App\Modules\Drivers\Queries;

use App\Http\Requests\Api\V1\Drivers\ListDriverTimesRequest;
use App\Modules\Drivers\Models\Driver;
use App\Modules\Drivers\Models\DriverActivity;
use App\Modules\Drivers\Services\ActivityAnomaly;
use App\Modules\Drivers\Services\WorkSessions;
use App\Modules\Organizations\Models\Organization;
use Carbon\CarbonImmutable;
use Illuminate\Contracts\Pagination\LengthAwarePaginator as Paginator;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Pagination\LengthAwarePaginator;

/**
 * Les activités des chauffeurs de l'organisation active, sur une période de ses
 * jours, les plus récentes d'abord.
 *
 * L'heure officielle et l'anomalie se calculent en PHP (`DriverActivity::timeSource`,
 * `ActivityAnomaly`) : les réécrire en SQL ferait deux vérités. D'où deux temps : un
 * parcours des seules colonnes horaires, borné par ce que la base sait trancher
 * (organisation, filtres, réception possible pour la période), garde les identifiants
 * retenus ; puis seules les lignes de la page se chargent, avec leurs relations.
 *
 * « Anomalies seulement » : une activité restée ouverte depuis avant la période en
 * fait partie, car elle attend toujours un responsable ; sans le filtre, la période
 * reste la période.
 */
final readonly class DriverActivityListQuery
{
    /** @var list<string> ce qu'il faut pour l'heure officielle et l'anomalie, sans plus. */
    private const array TIME_COLUMNS = [
        'id', 'activity_type', 'source', 'started_at_device', 'started_at', 'ended_at_device', 'ended_at', 'clock_offset_seconds', 'device_time_discarded',
    ];

    public function paginate(ListDriverTimesRequest $request, string $organizationId): Paginator
    {
        $organization = Organization::select(['id', 'timezone'])->findOrFail($organizationId);
        $timezone = (string) ($organization->timezone ?? config('app.timezone'));
        $start = CarbonImmutable::parse((string) $request->validated('from'), $timezone)->startOfDay();
        $end = CarbonImmutable::parse((string) $request->validated('to'), $timezone)->addDay()->startOfDay();
        $anomalies = $request->boolean('anomaly');

        /** @var array<string, int> $matches début officiel par identifiant */
        $matches = [];
        foreach ($this->candidates($request, $organizationId, $start, $end, $anomalies)->cursor() as $activity) {
            $activity->setRelation('organization', $organization);
            $begin = $activity->officialStart();
            $inPeriod = $begin->lt($end) && ($begin->gte($start) || ($anomalies && $activity->isOpen()));
            if ($inPeriod && (! $anomalies || ActivityAnomaly::of($activity) !== null)) {
                $matches[$activity->id] = $begin->getTimestamp();
            }
        }
        arsort($matches);

        $perPage = $request->getPerPage();
        $page = max(1, (int) $request->validated('page', 1));
        $ids = array_slice(array_keys($matches), ($page - 1) * $perPage, $perPage);

        return new LengthAwarePaginator($this->rows($ids, $organization), count($matches), $perPage, $page, [
            'path' => $request->url(), 'query' => $request->query(),
        ]);
    }

    /**
     * @return Builder<DriverActivity>
     */
    private function candidates(ListDriverTimesRequest $request, string $organizationId, CarbonImmutable $start, CarbonImmutable $end, bool $anomalies): Builder
    {
        $earliest = WorkSessions::earliestReceipt($start);

        return DriverActivity::select(self::TIME_COLUMNS)->where('organization_id', $organizationId)
            ->where('started_at', '<', WorkSessions::latestReceipt($end))
            ->where(static fn (Builder $query) => $query->where('started_at', '>=', $earliest)
                ->when($anomalies, static fn (Builder $inner) => $inner->orWhereNull('ended_at')))
            ->when($request->filled('driverId'), static fn (Builder $query) => $query->where('driver_id', $request->validated('driverId')))
            ->when($request->filled('providerId'), static fn (Builder $query) => $query->whereIn('driver_id', Driver::select('id')
                ->where('organization_id', $organizationId)->where('provider_id', $request->validated('providerId'))))
            ->when($request->filled('tourId'), static fn (Builder $query) => $query->where('tour_id', $request->validated('tourId')))
            ->when($request->filled('type'), static fn (Builder $query) => $query->where('activity_type', $request->validated('type')))
            ->when($anomalies, static fn (Builder $query) => $query->whereIn('activity_type', ActivityAnomaly::watchedTypes())
                // Corrigée et close : relue, plus d'anomalie. Corrigée mais encore ouverte : l'oubli demeure (`ActivityAnomaly`).
                ->where(static fn (Builder $reviewed) => $reviewed->where('source', '!=', DriverActivity::SOURCE_BACKOFFICE)->orWhereNull('ended_at')))
            ->orderBy('id');
    }

    /**
     * @param  list<string>  $ids  dans l'ordre de la page
     * @return Collection<int, DriverActivity>
     */
    private function rows(array $ids, Organization $organization): Collection
    {
        $order = array_flip($ids);
        $rows = DriverActivity::with(['driver:id,code,name,provider_id', 'driver.provider:id,name', 'tour:id,tour_number'])
            ->whereKey($ids)->get()->sortBy(static fn (DriverActivity $activity): int => $order[$activity->id])->values();
        $rows->each->setRelation('organization', $organization);

        return $rows;
    }
}
