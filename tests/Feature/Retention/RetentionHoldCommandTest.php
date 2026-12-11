<?php

use App\Modules\Audit\Models\AuditLog;
use App\Modules\Claims\Models\Claim;
use App\Modules\Identity\Models\User;
use App\Modules\Mobile\Models\MobileOperation;
use App\Modules\Organizations\Models\Organization;
use App\Modules\PackageAnomalies\Models\PackageAnomaly;
use App\Modules\PackageAnomalies\Support\AnomalyCodes;
use App\Modules\Retention\Models\RetentionHold;
use App\Modules\Tours\Models\TourReturn;
use Tests\Support\Mobile\SyncChain;

/**
 * Poser ou lever un gel est un geste d'une personne, à motif, sur une entité qui existe dans cette organisation.
 */
beforeEach(function (): void {
    $this->seed();
    $this->c = SyncChain::start($this);
    $this->args = fn (array $extra = []): array => ['organization' => $this->c->org->id, 'type' => 'tour', 'id' => $this->c->tour->id, '--by' => authUser()->email, '--reason' => 'Litige', ...$extra];
});

it('pose un gel signé, le lève signé et motivé', function (): void {
    $c = $this->c;
    $user = authUser();

    $this->artisan('tricolis:retention-hold', ($this->args)())->assertSuccessful();
    $hold = RetentionHold::sole();
    expect($hold->placed_by)->toBe($user->id)->and(AuditLog::where('action', 'retention_hold.placed')->sole()->user_id)->toBe($user->id);

    $this->artisan('tricolis:retention-hold', ($this->args)(['--release' => true, '--reason' => 'Litige clos']))->assertSuccessful();

    expect($hold->fresh()->released_at)->not->toBeNull()->and($hold->fresh()->released_by)->toBe($user->id)->and($hold->fresh()->release_reason)->toBe('Litige clos')
        ->and(AuditLog::where('action', 'retention_hold.released')->sole()->user_id)->toBe($user->id)
        ->and(json_encode(AuditLog::where('action', 'retention_hold.released')->sole()->new_values))->not->toContain('Litige clos');
});

it('exige un auteur, membre de l’organisation', function (): void {
    $outsider = User::factory()->create(['email' => 'dehors@ailleurs.test']);
    $args = ($this->args)();
    unset($args['--by']);

    $this->artisan('tricolis:retention-hold', $args)->assertFailed();
    $this->artisan('tricolis:retention-hold', ($this->args)(['--by' => 'inconnu@nulle.part']))->assertFailed();
    $this->artisan('tricolis:retention-hold', ($this->args)(['--by' => $outsider->email]))->assertFailed();

    expect(RetentionHold::count())->toBe(0);
});

it('exige un motif de levée et un auteur pour lever : le gel reste', function (): void {
    $this->artisan('tricolis:retention-hold', ($this->args)())->assertSuccessful();

    $noReason = ($this->args)(['--release' => true]);
    unset($noReason['--reason']);
    $noAuthor = ($this->args)(['--release' => true]);
    unset($noAuthor['--by']);
    $this->artisan('tricolis:retention-hold', $noReason)->assertFailed();
    $this->artisan('tricolis:retention-hold', $noAuthor)->assertFailed();

    expect(RetentionHold::sole()->released_at)->toBeNull();
});

it('accepte chaque type sur une entité existante de l’organisation', function (string $type): void {
    $c = $this->c;
    $c->push('driver', [$operation = $c->operation('type.inconnu', [])]);
    $id = match ($type) {
        'tour' => $c->tour->id,
        'package' => $c->line('C-1')->package_id,
        'claim' => Claim::factory()->create(['organization_id' => $c->org->id, 'customer_id' => $c->line('C-1')->package->order->customer_id])->id,
        'package_anomaly' => PackageAnomaly::create(['organization_id' => $c->org->id, 'package_id' => $c->line('C-1')->package_id, 'anomaly_type' => 'missing', 'source' => 'manual', 'status' => AnomalyCodes::found(), 'opened_at' => now(), 'version' => 1])->id,
        'tour_return' => TourReturn::create(['organization_id' => $c->org->id, 'tour_id' => $c->tour->id, 'depot_id' => $c->tour->depot_id])->id,
        'user' => authUser()->id,
        'mobile_operation' => MobileOperation::where('operation_id', $operation['operationId'])->value('id'),
        'reception' => $c->reception->id,
    };

    $this->artisan('tricolis:retention-hold', ($this->args)(['type' => $type, 'id' => $id]))->assertSuccessful();

    expect(RetentionHold::where('entity_type', $type)->where('entity_id', $id)->count())->toBe(1);
})->with(['tour', 'package', 'claim', 'package_anomaly', 'tour_return', 'user', 'mobile_operation', 'reception']);

it('refuse une entité inexistante, ou d’une autre organisation', function (string $type): void {
    $c = $this->c;
    $other = Organization::factory()->create();
    $foreign = match ($type) {
        'tour' => tap($c->tour->replicate(), static function ($tour) use ($other): void {
            $tour->forceFill(['organization_id' => $other->id, 'tour_number' => 'T-AUTRE'])->save();
        })->id,
        'user' => User::factory()->create()->id,
        default => '01JZZZZZZZZZZZZZZZZZZZZZZZ',
    };

    $this->artisan('tricolis:retention-hold', ($this->args)(['type' => $type, 'id' => $foreign]))->assertFailed();
    $this->artisan('tricolis:retention-hold', ($this->args)(['type' => $type, 'id' => '01JYYYYYYYYYYYYYYYYYYYYYYY']))->assertFailed();

    expect(RetentionHold::count())->toBe(0);
})->with(['tour', 'package', 'claim', 'package_anomaly', 'tour_return', 'user', 'mobile_operation', 'reception']);
