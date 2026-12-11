<?php

declare(strict_types=1);

namespace App\Modules\Resources\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Resources\Enums\ResourceType;
use App\Modules\Resources\Models\ResourceWorkSchedule;
use App\Modules\Resources\Support\DatedRows;
use App\Modules\Resources\Support\ValidityPeriod;
use App\Modules\Resources\Support\WorkSlots;
use App\Shared\Support\AuditContext;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Remplace l'horaire d'une ressource pour une période de validité exacte.
 *
 * Une période identique à une existante la remplace ; une période différente
 * qui en chevauche une autre est refusée (422 sur `slots`). Une liste vide
 * supprime l'horaire de cette période.
 */
final readonly class SyncWorkSchedule
{
    public function __construct(private WriteAuditLog $audit) {}

    /**
     * @param  list<array{weekday: int, startsAt: string, endsAt: string}>  $slots
     * @return Collection<int, ResourceWorkSchedule> les plages enregistrées
     */
    public function execute(ResourceType $type, string $resourceId, ValidityPeriod $period, array $slots, AuditContext $context): Collection
    {
        WorkSlots::assertValid($slots);
        $from = $period->from?->toDateString();
        $to = $period->to?->toDateString();

        return DB::transaction(function () use ($type, $resourceId, $period, $slots, $context, $from, $to): Collection {
            // Verrou sur la ressource : deux écritures simultanées ne se chevauchent pas.
            $resource = $type->modelClass()::query()->whereKey($resourceId)->lockForUpdate()->firstOrFail();
            $own = ResourceWorkSchedule::query()->where('resource_type', $type->value)->where('resource_id', $resourceId);

            if ($slots !== []) {
                // Toutes les lignes d'un horaire partagent leurs bornes : on écarte la même période.
                DatedRows::assertNoOverlap(
                    $own->clone()->where(fn (Builder $q) => $q->whereRaw('NOT (valid_from <=> ? AND valid_to <=> ?)', [$from, $to])),
                    $period,
                    null,
                    'slots',
                );
            }

            $samePeriod = fn (): Builder => $own->clone()->whereRaw('valid_from <=> ? AND valid_to <=> ?', [$from, $to]);
            $old = $samePeriod()->orderBy('weekday')->orderBy('starts_at')->get();
            $samePeriod()->delete();

            $saved = new Collection;
            foreach ($slots as $slot) {
                $saved->push(ResourceWorkSchedule::create([
                    'organization_id' => $context->organizationId,
                    'resource_type' => $type->value,
                    'resource_id' => $resourceId,
                    'weekday' => $slot['weekday'],
                    'starts_at' => $slot['startsAt'].':00',
                    'ends_at' => $slot['endsAt'].':00',
                    'valid_from' => $from,
                    'valid_to' => $to,
                ]));
            }

            $this->audit->execute(
                $context->organizationId, $context->user, 'resource.work_schedule_synced', $resource,
                ['validFrom' => $from, 'validTo' => $to, 'slots' => $this->describe($old)],
                ['validFrom' => $from, 'validTo' => $to, 'slots' => $this->describe($saved)],
                null, $context->ipAddress,
            );

            return $saved;
        });
    }

    /**
     * @param  Collection<int, ResourceWorkSchedule>  $rows
     * @return list<array{weekday: int, startsAt: string, endsAt: string}>
     */
    private function describe(Collection $rows): array
    {
        return $rows->sortBy(fn (ResourceWorkSchedule $r) => sprintf('%d%s', $r->weekday, $r->starts_at))
            ->map(fn (ResourceWorkSchedule $r) => ['weekday' => $r->weekday, 'startsAt' => $r->startsAtHm(), 'endsAt' => $r->endsAtHm()])
            ->values()->all();
    }
}
