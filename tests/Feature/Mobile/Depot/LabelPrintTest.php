<?php

use App\Modules\Customers\Models\Customer;
use App\Modules\Packages\Models\Package;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\Support\MobileUsers;
use Tests\Support\Receptions;

/**
 * Historique des impressions (objectif 7) : versé depuis l'appareil, idempotent, refusé pour un code qui n'est pas celui
 * du sujet ; une réimpression ne crée jamais de colis ; lisible au back-office.
 */
beforeEach(function (): void {
    $this->seed();
    $this->org = authOrganization();
    [, $this->depot] = MobileUsers::depotAgent($this->org);
    Receptions::reception(Customer::factory()->create(['organization_id' => $this->org->id]), $this->depot, '45879', ['B-1']);
    $this->b1 = Package::where('barcode', 'B-1')->sole();
    $this->print = fn (array $extra = [], ?string $operationId = null): array => $this->withHeaders(MobileUsers::headers($this, 'agent@depot.test'))->postJson('/api/v1/mobile/sync/operations', ['protocol' => 1, 'operations' => [[
        'operationId' => $operationId ?? (string) Str::uuid(), 'type' => 'label.print', 'dependsOn' => [], 'entityVersion' => null, 'target' => ['type' => 'package', 'id' => $this->b1->id],
        'occurredAtDevice' => '2026-11-16T08:00:00+01:00',
        'payload' => ['depotId' => $this->depot->id, 'kind' => 'package', 'subjectId' => $this->b1->id, 'code' => 'B-1', 'format' => '100x50', 'reason' => 'damaged_barcode', 'destination' => 'system', 'outcome' => 'dispatched', ...$extra],
    ]]])->assertOk()->json('results.0');
});

it('verse une réimpression à l’historique, une seule fois pour une opération rejouée, sans créer de colis', function (): void {
    $operation = (string) Str::uuid();
    expect(($this->print)([], $operation)['result'])->toBe('accepted');
    ($this->print)([], $operation);
    ($this->print)(['destination' => 'bluetooth', 'outcome' => 'failed', 'error' => 'Modèle non communiqué']);

    expect(DB::table('label_prints')->count())->toBe(2)->and(Package::count())->toBe(1);
    $this->actingAs(authUser())->withHeaders(['X-Organization-Id' => $this->org->id])
        ->getJson("/api/v1/label-prints?subjectType=package&subjectId={$this->b1->id}")->assertOk()
        ->assertJsonPath('data.0.outcome', 'failed')->assertJsonPath('data.1.reason', 'damaged_barcode');
});

it('refuse un code qui n’est pas celui du colis', function (): void {
    expect(($this->print)(['code' => 'AUTRE-1']))->toMatchArray(['result' => 'rejected', 'code' => 'not_found'])
        ->and(DB::table('label_prints')->count())->toBe(0);
});
