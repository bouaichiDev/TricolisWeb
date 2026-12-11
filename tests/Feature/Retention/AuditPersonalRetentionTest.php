<?php

use App\Modules\Audit\Models\AuditLog;
use App\Modules\Organizations\Models\Organization;
use App\Modules\PackageAnomalies\Models\PackageAnomaly;
use App\Modules\Retention\Models\RetentionHold;
use Tests\Support\Mobile\SyncChain;

/**
 * L'audit : les seuls champs personnels listés, passé le délai ; l'entrée reste, avec son marqueur. Rien de ce qui
 * concerne une enquête ouverte.
 */
beforeEach(function (): void {
    $this->seed();
    $this->c = SyncChain::start($this);
    $this->evidence = function (int $daysAgo = 400): AuditLog {
        $c = $this->c;
        $proof = $c->proof();
        $proof['payload'] += ['remark' => 'Remis à la voisine'];
        unset($proof['payload']['noSignatureReason']);
        $c->push('driver', [$proof]);
        $audit = AuditLog::where('action', 'mobile_operation.rejected')->orderByDesc('created_at')->orderByDesc('id')->firstOrFail();
        $audit->forceFill(['created_at' => now()->subDays($daysAgo), 'ip_address' => '203.0.113.9'])->save();

        return $audit;
    };
});

it('anonymise les seuls champs listés et garde action, entité, acteur, date, résultat, marqueur', function (): void {
    $audit = ($this->evidence)();
    $before = $audit->fresh();

    $this->artisan('tricolis:mobile-retention')->assertSuccessful();
    $after = $audit->fresh();

    expect($after->new_values['fields']['recipientName'])->toBe('[anonymisé]')
        ->and($after->new_values['fields']['remark'])->toBe('[anonymisé]')
        ->and($after->new_values['fields']['orderServiceId'])->toBe($before->new_values['fields']['orderServiceId'])
        ->and($after->new_values)->toHaveKey('anonymizedAt')
        ->and($after->new_values['result'])->toBe('rejected')->and($after->new_values['code'])->toBe('invalid')
        ->and($after->ip_address)->toBeNull()
        ->and($after->only(['action', 'entity_type', 'entity_id', 'user_id']))->toBe($before->only(['action', 'entity_type', 'entity_id', 'user_id']))
        ->and($after->created_at->toIso8601String())->toBe($before->created_at->toIso8601String())
        ->and(json_encode($after->new_values))->not->toContain('Anne Dupont')->not->toContain('voisine');
});

it('attend le délai, ne repasse pas sur une entrée anonymisée, et compte juste', function (): void {
    $young = ($this->evidence)(364);
    $old = ($this->evidence)(366);

    $this->artisan('tricolis:mobile-retention')->assertSuccessful();
    $marker = $old->fresh()->new_values['anonymizedAt'];
    $this->travel(1)->minutes();
    $this->artisan('tricolis:mobile-retention')->assertSuccessful();

    expect($young->fresh()->new_values['fields']['recipientName'])->toBe('Anne Dupont')
        ->and($old->fresh()->new_values['anonymizedAt'])->toBe($marker);
});

it('n’écrit rien en simulation', function (): void {
    $audit = ($this->evidence)();

    $this->artisan('tricolis:mobile-retention', ['--dry-run' => true])->assertSuccessful();

    expect($audit->fresh()->new_values['fields']['recipientName'])->toBe('Anne Dupont')->and($audit->fresh()->ip_address)->toBe('203.0.113.9');
});

it('n’anonymise pas ce qui concerne une anomalie ouverte sur un colis de la tournée, ni un gel', function (string $case): void {
    $c = $this->c;
    $audit = ($this->evidence)();
    if ($case === 'anomaly') {
        PackageAnomaly::create(['organization_id' => $c->org->id, 'package_id' => $c->line('C-2')->package_id, 'anomaly_type' => 'missing', 'source' => 'manual', 'status' => 'investigating', 'opened_at' => now(), 'version' => 1]);
    } else {
        RetentionHold::create(['organization_id' => $c->org->id, 'entity_type' => 'mobile_operation', 'entity_id' => $audit->entity_id, 'reason' => 'Enquête']);
    }

    $this->artisan('tricolis:mobile-retention')->assertSuccessful();

    expect($audit->fresh()->new_values['fields']['recipientName'])->toBe('Anne Dupont');
})->with(['anomaly', 'hold']);

it('garde une trace de chaque organisation, à part', function (): void {
    $audit = ($this->evidence)();
    $other = Organization::factory()->create();

    $this->artisan('tricolis:mobile-retention', ['--organization' => $other->id])->assertSuccessful();

    expect($audit->fresh()->new_values['fields']['recipientName'])->toBe('Anne Dupont')
        ->and(AuditLog::where('action', 'mobile_retention.executed')->pluck('organization_id')->all())->toBe([$other->id]);
});

it('pose et lève un gel, avec un motif, et l’audite sans le motif', function (): void {
    $c = $this->c;
    $args = ['organization' => $c->org->id, 'type' => 'tour', 'id' => $c->tour->id, '--by' => authUser()->email];

    $this->artisan('tricolis:retention-hold', $args)->assertFailed();
    $this->artisan('tricolis:retention-hold', ['organization' => $c->org->id, 'type' => 'nimporte', 'id' => 'x', '--reason' => 'y', '--by' => authUser()->email])->assertFailed();
    $this->artisan('tricolis:retention-hold', [...$args, '--reason' => 'Litige de Mme Martin'])->assertSuccessful();
    $this->artisan('tricolis:retention-hold', [...$args, '--reason' => 'Encore'])->assertSuccessful();

    expect(RetentionHold::whereNull('released_at')->where('entity_id', $c->tour->id)->count())->toBe(1)
        ->and(json_encode(AuditLog::where('action', 'retention_hold.placed')->sole()->new_values))->not->toContain('Martin');

    $this->artisan('tricolis:retention-hold', [...$args, '--release' => true, '--reason' => 'Litige clos'])->assertSuccessful();
    expect(RetentionHold::whereNull('released_at')->where('entity_id', $c->tour->id)->count())->toBe(0)
        ->and(AuditLog::where('action', 'retention_hold.released')->count())->toBe(1);
});
