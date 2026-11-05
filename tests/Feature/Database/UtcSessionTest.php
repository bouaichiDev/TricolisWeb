<?php

use App\Modules\Audit\Models\AuditLog;
use App\Modules\Dashboard\Services\DashboardContext;
use App\Modules\Mobile\Models\MobileOperation;
use App\Modules\Organizations\Models\Organization;
use App\Modules\Organizations\Support\OrganizationClock;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Tests\Support\Mobile\SyncChain;

/**
 * La session MySQL est en UTC : plus aucune heure n'y est impossible, et chaque date lue est celle écrite. Le jour
 * métier, lui, reste celui de l'organisation : le Maroc passe à UTC+1 sauf pendant le Ramadan (UTC+0 en 2026 du
 * 15 février au 22 mars, fuseau `Africa/Casablanca`).
 */
afterEach(function (): void {
    Carbon::setTestNow();
});

it('ouvre la session en UTC', function (): void {
    $row = DB::selectOne('SELECT @@session.time_zone AS tz, TIMESTAMPDIFF(SECOND, UTC_TIMESTAMP(), NOW()) AS offset_seconds');

    expect($row->tz)->toBe('+00:00')->and((int) $row->offset_seconds)->toBe(0);
    $this->artisan('tricolis:db-timezone-check')->assertSuccessful();
});

it('révèle une session qui n’est plus en UTC', function (): void {
    DB::statement("SET time_zone = '+01:00'");

    $this->artisan('tricolis:db-timezone-check')->assertFailed();

    DB::statement("SET time_zone = '+00:00'");
});

it('écrit et relit l’heure qui saute au Maroc, qui échouait à l’écriture en session SYSTEM', function (string $value): void {
    $org = Organization::factory()->create();
    $audit = AuditLog::create(['organization_id' => $org->id, 'action' => 'test', 'entity_type' => 'organization', 'entity_id' => $org->id, 'created_at' => $value]);

    expect(DB::table('audit_logs')->where('id', $audit->id)->value('created_at'))->toBe($value)
        ->and($audit->fresh()->created_at->toIso8601String())->toBe(str_replace(' ', 'T', $value).'+00:00')
        ->and($audit->fresh()->toArray()['created_at'])->toBe(str_replace(' ', 'T', $value).'.000000Z');
})->with([
    'le trou du 22 mars' => '2026-03-22 02:43:41',
    'l’heure repliée d’octobre' => '2026-10-25 01:30:00',
    'le dernier instant de l’hiver' => '2026-03-22 01:59:59',
]);

it('accepte une opération d’appareil datée de cette heure-là, sans rester en retry', function (): void {
    Carbon::setTestNow('2026-03-22 02:50:00');
    $this->seed();
    $c = SyncChain::start($this);
    $operation = [...$c->depart(true, 'Partie sans tout'), 'occurredAtDevice' => '2026-03-22T02:43:41Z'];

    [$result] = $c->push('driver', [$operation]);

    expect($result['result'])->toBe('accepted')
        ->and(MobileOperation::where('operation_id', $operation['operationId'])->sole()->occurred_at_device->toIso8601String())->toBe('2026-03-22T02:43:41+00:00')
        ->and($c->tour->fresh()->actual_start_at->toIso8601String())->toBe('2026-03-22T02:43:41+00:00');
});

it('suit le jour de l’organisation, pas le jour UTC', function (string $now, string $timezone, string $today): void {
    Carbon::setTestNow($now);
    $org = Organization::factory()->create(['timezone' => $timezone]);

    expect(OrganizationClock::today($org->id)->toDateString())->toBe($today)
        ->and(DashboardContext::forOrganization($org->id)->today->toDateString())->toBe($today);
})->with([
    'été : 23:30 UTC est déjà demain à Casablanca' => ['2026-07-01 23:30:00', 'Africa/Casablanca', '2026-07-02'],
    'Ramadan : 23:30 UTC reste aujourd’hui' => ['2026-03-01 23:30:00', 'Africa/Casablanca', '2026-03-01'],
    'après le Ramadan : un jour plus tard' => ['2026-03-23 23:30:00', 'Africa/Casablanca', '2026-03-24'],
    'à l’ouest, la veille' => ['2026-07-02 01:00:00', 'America/New_York', '2026-07-01'],
]);

it('borne un jour choisi aux instants de ce jour dans l’organisation', function (): void {
    $org = Organization::factory()->create(['timezone' => 'Africa/Casablanca']);

    expect(OrganizationClock::dayStart('2026-07-02', $org->id)->toIso8601String())->toBe('2026-07-01T23:00:00+00:00')
        ->and(OrganizationClock::dayEnd('2026-07-02', $org->id)->toIso8601String())->toBe('2026-07-02T23:00:00+00:00')
        ->and(OrganizationClock::dayStart('2026-03-01', $org->id)->toIso8601String())->toBe('2026-03-01T00:00:00+00:00');
});

it('retombe sur le fuseau par défaut quand le fuseau est illisible, sans rien lever', function (): void {
    $org = Organization::factory()->create(['timezone' => 'Mars/Olympus']);

    expect(OrganizationClock::timezone($org->id))->toBe('Africa/Casablanca')
        ->and(OrganizationClock::timezone(null))->toBe('Africa/Casablanca');
});
