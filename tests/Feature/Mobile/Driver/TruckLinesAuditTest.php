<?php

use App\Modules\Audit\Models\AuditLog;
use App\Modules\Tours\Enums\TourStatus;
use App\Modules\Tours\Models\TourStopService;
use App\Modules\Tours\Services\TruckLines;
use App\Shared\Database\MorphMap;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\Support\DriverLoading;

/**
 * Les chemins de synchronisation ne parcourent pas tout le journal d'audit :
 * les chargements cherchés par tournée sont bornés par organisation, action et
 * date (celle des tournées moins une marge).
 */
beforeEach(function (): void {
    $this->seed();
    Carbon::setTestNow('2026-10-31 12:00:00');
    $this->s = DriverLoading::scenario();
    $this->s->tour->update(['status' => TourStatus::IN_PROGRESS]);
    config(['mobile.returns.audit_margin_days' => 10]);
    $this->loadAudit = fn (string $code, Carbon $at) => AuditLog::forceCreate([
        'id' => (string) Str::ulid(), 'organization_id' => $this->s->org->id, 'action' => TruckLines::LOADED_ACTION, 'entity_type' => MorphMap::ORDER_SERVICE_PACKAGE,
        'entity_id' => ($this->s->line)($code)->id, 'new_values' => ['tourId' => $this->s->tour->id], 'created_at' => $at,
    ]);
});

it('borne par la date de la tournée moins la marge, et retrouve un chargement dans cette marge', function (): void {
    ($this->loadAudit)('B-1', now()->subDays(9));
    ($this->loadAudit)('B-2', now()->subDays(11));
    TourStopService::query()->update(['is_active_assignment' => false]);
    DB::enableQueryLog();

    $lines = TruckLines::of($this->s->tour->fresh())->get()->pluck('id')->all();
    $sql = collect(DB::getQueryLog())->pluck('query')->first(static fn (string $query): bool => str_contains($query, 'audit_logs'));

    expect($lines)->toBe([($this->s->line)('B-1')->id])
        ->and($sql)->toContain('`organization_id` =')->toContain('`action` =')->toContain('`created_at` >=');
});

it('borne aussi la recherche sur plusieurs tournées, à partir de la plus ancienne', function (): void {
    ($this->loadAudit)('B-1', now()->subDays(9));
    ($this->loadAudit)('B-2', now()->subDays(11));

    expect(array_keys(TruckLines::lastLoadedOn(collect([$this->s->tour->fresh()]))))->toBe([($this->s->line)('B-1')->id]);
});

it('ne borne pas pour une tournée sans date (la colonne est obligatoire, le code reste prudent)', function (): void {
    ($this->loadAudit)('B-2', now()->subDays(400));
    TourStopService::query()->update(['is_active_assignment' => false]);
    $tour = $this->s->tour->fresh();
    $tour->tour_date = null;

    expect(TruckLines::of($tour)->pluck('id')->all())->toBe([($this->s->line)('B-2')->id])
        ->and(array_keys(TruckLines::lastLoadedOn(collect([$tour]))))->toBe([($this->s->line)('B-2')->id]);
});
