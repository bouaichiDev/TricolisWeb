<?php

use App\Modules\Audit\Models\AuditLog;
use App\Modules\Tours\Enums\TourStatus;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Models\TourReturn;
use App\Modules\Tours\Models\TourReturnLine;
use Illuminate\Database\QueryException;
use Tests\Support\DriverLoading;
use Tests\Support\MobileUsers;

/**
 * Les règles du retour : pas de fin de déchargement avant le départ, pas de
 * clôture sans (déclaration et départ) ou tournée terminale ; un colis non
 * retrouvé reste une donnée, et le retour clos reste servi tant qu'il en porte.
 */
beforeEach(function (): void {
    $this->seed();
    $this->s = DriverLoading::scenario();
    $this->headers = ['driver' => MobileUsers::headers($this, 'chauffeur@depot.test'), 'depot' => MobileUsers::headers($this, 'agent@depot.test')];
    $this->as = function (string $who, array $operations): array {
        app('auth')->forgetGuards();

        return $this->withHeaders($this->headers[$who])->postJson('/api/v1/mobile/sync/operations', ['protocol' => 1, 'operations' => $operations])->assertOk()->json('results');
    };
    $this->op = fn (string $type, array $payload = []): array => DriverLoading::operation($type, $this->s->tour, $payload);
    $this->confirm = fn (array $payload = []): array => ($this->op)('depot.return.confirm', ['packageBarcode' => 'B-1', 'condition' => 'ok', ...$payload]);
    $this->unload = fn (): array => ($this->op)('tour.package.unload', ['packageBarcode' => 'B-1', 'condition' => 'ok']);
    $this->returns = function (): array {
        app('auth')->forgetGuards();

        return $this->withHeaders($this->headers['depot'])->getJson("/api/v1/mobile/sync/bootstrap?scope=depot:{$this->s->tour->depot_id}")->assertOk()->json('entities.tourReturns');
    };
    $this->depart = fn (array $extra = []): bool => $this->s->tour->update(['status' => TourStatus::IN_PROGRESS, 'actual_start_at' => now(), ...$extra]);
    ($this->as)('driver', [($this->op)('tour.package.load', ['packageBarcode' => 'B-1'])]);
});

it('sert les statuts terminaux de tournée', function (): void {
    config(['mobile.returns.terminal_tour_statuses' => ['completed']]);
    app('auth')->forgetGuards();

    expect($this->withHeaders($this->headers['driver'])->getJson('/api/v1/mobile/sync/bootstrap?scope=driver')->json('referentials.settings.returns.terminalTourStatuses'))->toBe(['completed']);
});

it('refuse la fin du déchargement d’une tournée pas encore partie, sans rien créer', function (): void {
    [$early] = ($this->as)('driver', [($this->op)('tour.return.submit', ['reason' => 'Trop tôt'])]);

    expect($early['code'])->toBe('invalid')->and($early['message'])->toContain('pas encore partie')->and(TourReturn::count())->toBe(0);
});

it('accepte la fin du déchargement une fois partie, ou sur une tournée terminale jamais partie', function (array $attributes): void {
    $this->s->tour->update($attributes);

    [$submit] = ($this->as)('driver', [($this->op)('tour.return.submit', ['reason' => 'Reste un colis'])]);

    expect($submit['result'])->toBe('accepted');
})->with([
    'partie' => [['status' => TourStatus::IN_PROGRESS, 'actual_start_at' => '2026-10-31 07:00:00']],
    'terminée' => [['status' => TourStatus::COMPLETED]],
    'annulée' => [['status' => TourStatus::CANCELLED]],
]);

it('refuse de clore un retour avant le départ, même tous les colis confirmés', function (): void {
    ($this->as)('driver', [($this->unload)()]);
    ($this->as)('depot', [($this->confirm)()]);

    [$closed] = ($this->as)('depot', [($this->op)('depot.return.close')]);
    $row = ($this->returns)()[0];

    expect($closed['code'])->toBe('invalid')->and(TourReturn::sole()->reconciled_at)->toBeNull()
        ->and($row)->toMatchArray(['closable' => false, 'actualStartAt' => null, 'tourStatus' => 'planned']);
});

it('refuse de clore une tournée partie sans la déclaration du chauffeur, accepte avec', function (): void {
    ($this->depart)();
    [$noSubmit] = ($this->as)('depot', [($this->op)('depot.return.close', ['reason' => 'x'])]);
    $before = ($this->returns)()[0]['closable'];
    ($this->as)('driver', [($this->unload)(), ($this->op)('tour.return.submit')]);
    $after = ($this->returns)()[0]['closable'];
    [, $closed] = ($this->as)('depot', [($this->confirm)(), ($this->op)('depot.return.close')]);

    expect($noSubmit['code'])->toBe('invalid')->and($before)->toBeFalse()->and($after)->toBeTrue()->and($closed['result'])->toBe('accepted');
});

it('clôt une tournée terminale sans déclaration, même jamais partie', function (string $status): void {
    $this->s->tour->update(['status' => $status]);

    [$closed] = ($this->as)('depot', [($this->op)('depot.return.close', ['reason' => 'Rien vu revenir'])]);

    expect($closed['result'])->toBe('accepted')->and($closed['data']['closable'])->toBeFalse();
})->with(['completed', 'cancelled']);

it('garde en donnée chaque colis non retrouvé, et sert le retour clos jusqu’à ce qu’il soit retrouvé', function (): void {
    ($this->depart)();
    ($this->as)('driver', [($this->op)('tour.return.submit', ['reason' => 'Oublié au fond'])]);
    [$closed] = ($this->as)('depot', [($this->op)('depot.return.close', ['reason' => 'Introuvable'])]);
    $row = TourReturnLine::sole();
    $served = ($this->returns)();

    expect($closed['data']['lines'][0])->toMatchArray(['barcode' => 'B-1', 'status' => 'loaded', 'missing' => true, 'confirmedAt' => null])
        ->and($row->only(['order_service_package_id', 'package_id', 'confirmed_at']))->toBe(['order_service_package_id' => ($this->s->line)('B-1')->id, 'package_id' => ($this->s->line)('B-1')->package_id, 'confirmed_at' => null])
        ->and($served)->toHaveCount(1)->and($served[0]['reconciledAt'])->not->toBeNull()->and($served[0]['closable'])->toBeFalse();

    [$found] = ($this->as)('depot', [($this->confirm)()]);
    [$again] = ($this->as)('depot', [($this->op)('depot.return.close', ['reason' => 'Autre'])]);

    expect($found['result'])->toBe('accepted')->and($found['data']['lines'][0])->toMatchArray(['status' => 'returned', 'missing' => false])
        ->and(AuditLog::where('action', 'order_service_package.returned')->sole()->new_values['afterReconciliation'])->toBeTrue()
        ->and($again['result'])->toBe('accepted')->and(TourReturn::sole()->reconciliation_reason)->toBe('Introuvable')
        ->and(AuditLog::where('action', 'tour.return_reconciled')->count())->toBe(1)
        ->and(($this->returns)())->toBe([]);
});

it('ne garde pas servi un retour clos dont le colis n’attend plus de confirmation', function (): void {
    ($this->depart)();
    ($this->as)('driver', [($this->op)('tour.return.submit', ['reason' => 'Oublié'])]);
    ($this->as)('depot', [($this->op)('depot.return.close', ['reason' => 'Introuvable'])]);
    ($this->s->line)('B-1')->forceFill(['status' => 'delivered'])->save();

    expect(($this->returns)())->toBe([]);
});

it('sert un retour commencé quel que soit son âge ; la fenêtre ne vaut que sans retour commencé', function (): void {
    ($this->depart)(['tour_date' => now()->subDays(30)->toDateString()]);
    $old = ($this->returns)();
    ($this->as)('driver', [($this->unload)()]);

    expect($old)->toBe([])->and(collect(($this->returns)())->pluck('tourNumber')->all())->toBe(['T-MOI']);
});

it('sert une tournée annulée qui était partie, pas celle qui n’est jamais partie', function (): void {
    $this->s->tour->update(['status' => TourStatus::CANCELLED]);
    $never = ($this->returns)();
    $this->s->tour->update(['actual_start_at' => now()]);

    expect($never)->toBe([])->and(collect(($this->returns)())->pluck('tourNumber')->all())->toBe(['T-MOI']);
});

it('refuse de supprimer une tournée qui porte un retour, avec un message clair', function (): void {
    ($this->as)('driver', [($this->unload)()]);
    app('auth')->forgetGuards();

    $this->actingAs(authUser(), 'sanctum')->withHeaders(['X-Organization-Id' => $this->s->org->id])
        ->deleteJson("/api/v1/tours/{$this->s->tour->id}")->assertUnprocessable()->assertJsonValidationErrors('tour');

    expect(Tour::whereKey($this->s->tour->id)->exists())->toBeTrue()->and(TourReturn::count())->toBe(1)
        ->and(fn () => Tour::whereKey($this->s->tour->id)->toBase()->delete())->toThrow(QueryException::class);
});
