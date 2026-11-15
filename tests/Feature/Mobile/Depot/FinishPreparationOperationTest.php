<?php

use App\Modules\Agencies\Models\Depot;
use App\Modules\Agencies\Models\DepotDock;
use App\Modules\Audit\Models\AuditLog;
use App\Modules\Customers\Models\Customer;
use App\Modules\Mobile\Sync\DepotTours;
use App\Modules\Packages\Models\Package;
use App\Modules\Tours\Models\TourPreparation;
use Illuminate\Support\Str;
use Tests\Support\MobileTours;
use Tests\Support\MobileUsers;
use Tests\Support\Receptions;

/**
 * `tour.preparation.finish` (écart 9) : fin de préparation au quai choisi, sans toucher au
 * statut de la tournée ; le reste à préparer est gardé ; quai d'un autre dépôt ou inactif refusé.
 */
beforeEach(function (): void {
    $this->seed();
    $this->org = authOrganization();
    [, $this->depot] = MobileUsers::depotAgent($this->org);
    $customer = Customer::factory()->create(['organization_id' => $this->org->id, 'code' => 'ikea']);
    Receptions::reception($customer, $this->depot, '45879', ['B-1', 'B-2']);
    $this->tour = MobileTours::tour($this->depot, 'T-JOUR');
    $b1 = Package::where('barcode', 'B-1')->sole();
    MobileTours::plan($this->tour, $b1->order, [$b1, Package::where('barcode', 'B-2')->sole()]);
    $dock = fn (Depot $depot, string $code, string $status = 'active'): DepotDock => DepotDock::create(['organization_id' => $this->org->id, 'depot_id' => $depot->id, 'code' => $code, 'name' => "Quai {$code}", 'status' => $status]);
    $this->q1 = $dock($this->depot, 'Q1');
    $this->q2 = $dock($this->depot, 'Q2');
    $this->closed = $dock($this->depot, 'Q9', 'inactive');
    $this->elsewhere = $dock(Depot::factory()->forAgency($this->depot->agency)->create(), 'X1');
    $this->finish = fn (?string $dockId): array => $this->withHeaders(MobileUsers::headers($this, 'agent@depot.test'))->postJson('/api/v1/mobile/sync/operations', ['protocol' => 1, 'operations' => [[
        'operationId' => (string) Str::uuid(), 'type' => 'tour.preparation.finish', 'dependsOn' => [], 'entityVersion' => null,
        'target' => ['type' => 'tour', 'id' => $this->tour->id], 'occurredAtDevice' => '2026-11-15T08:00:00+01:00',
        'payload' => ['tourId' => $this->tour->id, 'dockId' => $dockId],
    ]]])->assertOk()->json('results.0');
});

it('termine la préparation au quai choisi, garde le reste à préparer, sans changer le statut de la tournée', function (): void {
    $status = $this->tour->fresh()->status;

    $result = ($this->finish)($this->q1->id);

    expect($result['result'])->toBe('accepted')
        ->and($result['data']['preparation'])->toMatchArray(['remaining' => 2, 'dock' => ['id' => $this->q1->id, 'code' => 'Q1', 'name' => 'Quai Q1']])
        ->and($this->tour->fresh()->status)->toBe($status)
        ->and(AuditLog::where('action', 'tour.preparation_finished')->count())->toBe(1);
});

it('ne réécrit rien rejouée au même quai, et change de quai en l’auditant', function (): void {
    ($this->finish)($this->q1->id);
    ($this->finish)($this->q1->id);
    ($this->finish)($this->q2->id);

    expect(TourPreparation::sole())->depot_dock_id->toBe($this->q2->id)->version->toBe(2)
        ->and(AuditLog::where('action', 'tour.preparation_finished')->count())->toBe(2);
});

it('refuse un quai inactif ou d’un autre dépôt, accepte sans quai', function (): void {
    expect(($this->finish)($this->closed->id))->toMatchArray(['result' => 'rejected', 'code' => 'invalid'])
        ->and(($this->finish)($this->elsewhere->id))->toMatchArray(['result' => 'rejected', 'code' => 'invalid'])
        ->and(($this->finish)(null)['data']['preparation']['dock'])->toBeNull();
});

it('sert les quais actifs du dépôt avec ses tournées', function (): void {
    $snapshot = app(DepotTours::class)->snapshot($this->org->id, $this->depot->id);

    expect(array_column($snapshot['depotDocks'], 'code'))->toBe(['Q1', 'Q2']);
});

it('montre la fin de préparation et son quai sur la fiche tournée du back-office', function (): void {
    ($this->finish)($this->q1->id);

    $this->actingAs(authUser())->withHeaders(['X-Organization-Id' => $this->org->id])->getJson("/api/v1/tours/{$this->tour->id}")->assertOk()
        ->assertJsonPath('data.preparation.remaining', 2)->assertJsonPath('data.preparation.dock', ['code' => 'Q1', 'name' => 'Quai Q1']);
});
