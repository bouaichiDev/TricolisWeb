<?php

use App\Modules\Mobile\Models\MobileDevice;
use App\Modules\Mobile\Models\MobileOperation;
use App\Modules\Mobile\Services\MobileSyncReport;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Str;
use Tests\Support\MobileUsers;

/**
 * Le rapport d'exploitation de la synchronisation : à partir du seul journal `mobile_operations`, volumes et taux par
 * type, délais entre le geste et sa réception, échecs par appareil. Aucune réponse, aucun contenu, aucun nom.
 */
beforeEach(function (): void {
    $this->seed();
    [$membership] = MobileUsers::depotAgent(authOrganization());
    $this->device = fn (string $uid): MobileDevice => MobileDevice::create([
        'user_id' => $membership->user_id, 'organization_id' => $membership->organization_id, 'device_uid' => $uid, 'name' => "Téléphone de {$uid}", 'platform' => 'android',
    ]);
    $this->journal = fn (MobileDevice $device, string $type, string $result, ?int $delaySeconds, ?int $receivedDaysAgo = 0): MobileOperation => MobileOperation::create([
        'operation_id' => (string) Str::uuid(), 'device_id' => $device->id, 'user_id' => $device->user_id, 'organization_id' => $device->organization_id, 'type' => $type,
        'occurred_at_device' => $delaySeconds === null ? null : now()->subDays($receivedDaysAgo)->subSeconds($delaySeconds), 'received_at' => now()->subDays($receivedDaysAgo),
        'result' => $result, 'response' => ['operationId' => 'x', 'result' => $result, 'data' => ['recipient' => 'Anne Dupont-Secrete']],
    ]);
    $this->a = ($this->device)('A');
    $this->b = ($this->device)('B');
});

it('compte par type, calcule les taux et les délais p50 / p95, ignore les heures inconnues', function (): void {
    foreach ([10, 20, 30, 40, 50, 60, 70, 80, 90, 100] as $delay) {
        ($this->journal)($this->a, 'tour.package.load', $delay <= 50 ? 'accepted' : ($delay <= 80 ? 'conflict' : 'rejected'), $delay);
    }
    ($this->journal)($this->a, 'tour.package.load', 'accepted', null);
    ($this->journal)($this->b, 'tour.depart', 'accepted', 5);

    $report = app(MobileSyncReport::class)->build(7);
    $load = collect($report['types'])->firstWhere('type', 'tour.package.load');

    expect($report['total'])->toBe(12)
        ->and($load)->toMatchArray(['total' => 11, 'accepted' => 6, 'conflict' => 3, 'rejected' => 2, 'acceptedRate' => 54.5, 'conflictRate' => 27.3, 'rejectedRate' => 18.2])
        ->and($load['p50Seconds'])->toBe(50)->and($load['p95Seconds'])->toBe(100)
        ->and(collect($report['types'])->firstWhere('type', 'tour.depart'))->toMatchArray(['total' => 1, 'p50Seconds' => 5, 'p95Seconds' => 5]);
});

it('compte les échecs par appareil, sans lister ceux qui n’en ont pas', function (): void {
    ($this->journal)($this->a, 'tour.package.load', 'conflict', 1);
    ($this->journal)($this->a, 'tour.package.load', 'rejected', 1);
    ($this->journal)($this->b, 'tour.package.load', 'accepted', 1);

    expect(app(MobileSyncReport::class)->build(7)['devices'])->toBe([['device' => $this->a->id, 'total' => 2, 'failures' => 2, 'rejected' => 1, 'conflict' => 1]]);
});

it('s’arrête à la fenêtre demandée', function (): void {
    ($this->journal)($this->a, 'tour.depart', 'accepted', 1, 1);
    ($this->journal)($this->a, 'tour.depart', 'accepted', 1, 10);

    expect(app(MobileSyncReport::class)->build(7)['total'])->toBe(1)
        ->and(app(MobileSyncReport::class)->build(30)['total'])->toBe(2);
});

it('affiche le rapport sans donnée sensible', function (): void {
    ($this->journal)($this->a, 'tour.package.load', 'conflict', 12);

    expect(Artisan::call('tricolis:mobile-sync-report', ['--days' => 7]))->toBe(0);
    $output = Artisan::output();

    expect($output)->toContain('tour.package.load')->toContain('12')->toContain($this->a->id)
        ->not->toContain('Anne Dupont-Secrete')->not->toContain('Téléphone de');
});

it('dit qu’il n’y a rien sur une fenêtre vide, et refuse une fenêtre invalide', function (): void {
    $this->artisan('tricolis:mobile-sync-report')->assertSuccessful()->expectsOutputToContain('Aucune opération');
    $this->artisan('tricolis:mobile-sync-report', ['--days' => 0])->assertFailed();
    $this->artisan('tricolis:mobile-sync-report', ['--days' => 'abc'])->assertFailed();
});
