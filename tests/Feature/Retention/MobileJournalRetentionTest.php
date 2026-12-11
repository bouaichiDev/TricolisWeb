<?php

use App\Console\Commands\MobileRetentionCommand;
use App\Modules\Audit\Models\AuditLog;
use App\Modules\Claims\Models\Claim;
use App\Modules\Mobile\Models\MobileOperation;
use App\Modules\Organizations\Models\Organization;
use App\Modules\PackageAnomalies\Models\PackageAnomaly;
use App\Modules\Retention\Models\RetentionHold;
use App\Modules\Tours\Models\TourReturn;
use Illuminate\Console\Scheduling\Schedule;
use Tests\Support\Mobile\SyncChain;

/**
 * Le journal en deux temps (90 jours : réduit ; 365 jours : supprimé), ce qui n'y passe jamais, et le rejeu qui reste
 * cohérent. Bornes, simulation, idempotence, isolation par organisation.
 */
beforeEach(function (): void {
    $this->seed();
    $this->c = SyncChain::start($this);
    $this->pushed = function (int $daysAgo, ?array $operation = null): MobileOperation {
        $operation ??= $this->c->operation('type.inconnu', []);
        $this->c->push('driver', [$operation]);
        $row = MobileOperation::where('operation_id', $operation['operationId'])->sole();
        $row->forceFill(['received_at' => now()->subDays($daysAgo), 'occurred_at_device' => now()->subDays($daysAgo)])->save();

        return $row;
    };
    $this->retain = fn (array $options = []) => $this->artisan('tricolis:mobile-retention', $options);
});

it('réduit la réponse après le délai, garde l’accusé, et ne touche pas à la ligne d’un jour plus jeune', function (): void {
    $old = ($this->pushed)(91);
    $young = ($this->pushed)(89);
    $original = $young->response;

    ($this->retain)()->assertSuccessful();

    expect($old->fresh()->response)->toMatchArray(['operationId' => $old->operation_id, 'result' => $old->result, 'minimized' => true])
        ->not->toHaveKeys(['current', 'errors'])
        ->and($old->fresh()->type)->toBe($old->type)->and($old->fresh()->target_id)->toBe($old->target_id)->and($old->fresh()->entity_version)->toBe($old->entity_version)
        ->and($young->fresh()->response)->toBe($original);
});

it('garde la forme d’un accusé accepté au rejeu : `data` vide, le même résultat, sans réappliquer', function (): void {
    $c = $this->c;
    $operation = $c->depart(true, 'Partie sans tout');
    $row = ($this->pushed)(100, $operation);
    expect($row->result)->toBe('accepted');

    ($this->retain)()->assertSuccessful();
    $actual = $c->tour->fresh()->actual_start_at;
    [$replay] = $c->push('driver', [$operation]);

    expect($replay)->toMatchArray(['operationId' => $operation['operationId'], 'result' => 'accepted', 'data' => [], 'minimized' => true])
        ->and($c->tour->fresh()->actual_start_at?->toIso8601String())->toBe($actual?->toIso8601String())
        ->and(MobileOperation::where('operation_id', $operation['operationId'])->count())->toBe(1);
});

it('supprime après le délai, à la borne près, et d’après l’heure la plus récente de la ligne', function (): void {
    $gone = ($this->pushed)(366);
    $kept = ($this->pushed)(364);
    $ahead = ($this->pushed)(366);
    $ahead->forceFill(['occurred_at_device' => now()->subDays(360)])->save();

    ($this->retain)()->assertSuccessful();

    expect(MobileOperation::find($gone->id))->toBeNull()
        ->and(MobileOperation::find($kept->id))->not->toBeNull()
        ->and(MobileOperation::find($ahead->id))->not->toBeNull();
});

it('ne touche jamais à un conflit', function (): void {
    $row = ($this->pushed)(400);
    $row->forceFill(['result' => 'conflict', 'occurred_at_device' => null, 'response' => ['operationId' => $row->operation_id, 'result' => 'conflict', 'current' => ['status' => 'x']]])->save();

    ($this->retain)()->assertSuccessful();

    expect($row->fresh()->response['current'])->toBe(['status' => 'x']);
});

it('épargne ce qui concerne une anomalie non résolue, une réclamation ouverte, un retour non clos, un gel', function (string $case): void {
    $c = $this->c;
    $row = ($this->pushed)(400);
    $package = $c->line('C-1')->package;
    $release = match ($case) {
        'anomaly' => (function () use ($c, $package) {
            $anomaly = PackageAnomaly::create(['organization_id' => $c->org->id, 'package_id' => $package->id, 'anomaly_type' => 'missing', 'source' => 'manual', 'status' => 'open', 'opened_at' => now(), 'version' => 1]);

            return static fn () => $anomaly->forceFill(['status' => 'found'])->save();
        })(),
        'claim' => (function () use ($c) {
            $claim = Claim::create(['organization_id' => $c->org->id, 'customer_id' => $c->service->order->customer_id, 'tour_id' => $c->tour->id, 'title' => 'Litige', 'claim_type' => 'other', 'status' => 'open', 'created_at' => now()]);

            return static fn () => $claim->forceFill(['closed_at' => now()])->save();
        })(),
        'return' => (function () use ($c) {
            $return = TourReturn::create(['organization_id' => $c->org->id, 'tour_id' => $c->tour->id, 'version' => 1]);

            return static fn () => $return->forceFill(['reconciled_at' => now()])->save();
        })(),
        'hold' => (function () use ($c) {
            $hold = RetentionHold::create(['organization_id' => $c->org->id, 'entity_type' => 'tour', 'entity_id' => $c->tour->id, 'reason' => 'Enquête']);

            return static fn () => $hold->forceFill(['released_at' => now()])->save();
        })(),
    };

    ($this->retain)()->assertSuccessful();
    expect(MobileOperation::find($row->id))->not->toBeNull()
        ->and(MobileOperation::find($row->id)->response)->not->toHaveKey('minimized');

    // Levé : la ligne repart à l'exécution suivante.
    $release();
    ($this->retain)()->assertSuccessful();
    expect(MobileOperation::find($row->id))->toBeNull();
})->with(['anomaly', 'claim', 'return', 'hold']);

it('en simulation, compte sans rien écrire ni tracer', function (): void {
    $row = ($this->pushed)(400);
    $young = ($this->pushed)(100);

    ($this->retain)(['--dry-run' => true])->assertSuccessful()->expectsOutputToContain('Simulation')
        ->expectsTable(['Organisation', 'Supprimées', 'Réduites', 'Anonymisées', 'Protégées'], Organization::orderBy('id')->pluck('id')->map(fn (string $id): array => [$id, $id === $this->c->org->id ? 1 : 0, $id === $this->c->org->id ? 1 : 0, 0, 0])->all());

    expect(MobileOperation::find($row->id))->not->toBeNull()
        ->and($young->fresh()->response)->not->toHaveKey('minimized')
        ->and(AuditLog::where('action', MobileRetentionCommand::AUDIT_ACTION)->count())->toBe(0);
});

it('rejouée, ne fait rien de plus ; trace chaque exécution par des compteurs seulement', function (): void {
    ($this->pushed)(400);
    ($this->pushed)(100);

    ($this->retain)()->assertSuccessful();
    $after = MobileOperation::orderBy('id')->get()->toArray();
    ($this->retain)()->assertSuccessful();

    $audit = AuditLog::where('action', MobileRetentionCommand::AUDIT_ACTION)->where('organization_id', $this->c->org->id)->orderBy('id')->get();
    expect(MobileOperation::orderBy('id')->get()->toArray())->toBe($after)
        ->and($audit)->toHaveCount(2)
        ->and($audit[0]->new_values)->toEqual(['deleted' => 1, 'minimized' => 1, 'anonymized' => 0, 'protected' => 0])
        ->and($audit[1]->new_values)->toEqual(['deleted' => 0, 'minimized' => 0, 'anonymized' => 0, 'protected' => 0])
        ->and($audit[0]->user_id)->toBeNull()->and($audit[0]->ip_address)->toBeNull();
});

it('reste dans son organisation : le gel de l’une ne protège pas l’autre, l’option limite', function (): void {
    $row = ($this->pushed)(400);
    $other = Organization::factory()->create();
    RetentionHold::create(['organization_id' => $other->id, 'entity_type' => 'tour', 'entity_id' => $this->c->tour->id, 'reason' => 'Ailleurs']);

    ($this->retain)(['--organization' => $other->id])->assertSuccessful();
    expect(MobileOperation::find($row->id))->not->toBeNull();

    ($this->retain)()->assertSuccessful();
    expect(MobileOperation::find($row->id))->toBeNull();
});

it('avance par tranches, au-delà d’une ligne protégée', function (): void {
    config(['retention.chunk' => 1]);
    $first = ($this->pushed)(400);
    $second = ($this->pushed)(400);
    $third = ($this->pushed)(100);
    RetentionHold::create(['organization_id' => $this->c->org->id, 'entity_type' => 'mobile_operation', 'entity_id' => min($first->id, $second->id), 'reason' => 'Enquête']);

    ($this->retain)()->assertSuccessful();

    expect(MobileOperation::whereKey([$first->id, $second->id])->count())->toBe(1)
        ->and($third->fresh()->response)->toHaveKey('minimized');
});

it('refuse de tourner si le journal ne survit pas à l’appareil le plus longtemps hors ligne', function (): void {
    $row = ($this->pushed)(400);
    config(['retention.mobile_operations.delete_after_days' => 7, 'mobile.driver.max_offline_days' => 7]);

    ($this->retain)()->assertFailed()->expectsOutputToContain('max_offline_days');

    expect(MobileOperation::find($row->id))->not->toBeNull();
});

it('suit la configuration et reste planifiée chaque jour sans chevauchement', function (): void {
    config(['retention.mobile_operations.minimize_after_days' => 30]);
    $row = ($this->pushed)(31);
    ($this->retain)()->assertSuccessful();
    expect($row->fresh()->response)->toHaveKey('minimized');

    $event = collect(app(Schedule::class)->events())->first(static fn ($event) => str_contains((string) $event->command, 'tricolis:mobile-retention'));
    expect($event)->not->toBeNull()->and($event->withoutOverlapping)->toBeTrue()->and($event->expression)->toBe('10 3 * * *');
});
