<?php

use App\Modules\Audit\Models\AuditLog;
use App\Modules\Fleet\Models\Vehicle;
use App\Modules\Packages\Models\Package;
use App\Modules\Tours\Enums\TourStatus;
use App\Modules\Tours\Enums\TourStopStatus;
use App\Modules\Tours\Models\TourReturnLine;
use App\Modules\Tours\Models\TourStop;
use App\Modules\Tours\Services\TourCompletionAnomalies;
use Illuminate\Support\Facades\DB;
use Tests\Support\Mobile\Restitution;

/**
 * La garde physique d'un colis quand la tournée change de chauffeur : le dernier chargement audité dit qui l'a. Un autre camion
 * (ou un camion inconnu) : le nouveau chauffeur ne le prend ni ne le livre, l'ancien le restitue ou le dépôt le reprend. Le
 * même camion : le scan du nouveau chauffeur est le transfert, audité.
 */
beforeEach(function (): void {
    $this->seed();
    $this->loads = fn (string $barcode) => AuditLog::where('action', 'order_service_package.loaded')->where('entity_id', $this->r->c->line($barcode)->id);
    $this->lastLoader = fn (string $barcode) => ($this->loads)($barcode)->orderByDesc('created_at')->orderByDesc('id')->value('user_id');
});

it('refuse le scan du nouveau chauffeur tant que l’ancien, dans un autre camion, n’a pas restitué', function (): void {
    $this->r = Restitution::loaded($this);
    $c = $this->r->c;
    $this->r->reassign();
    $before = ($this->lastLoader)('C-1');

    [$scan] = $this->r->pushNewcomer([$c->load('C-1')]);

    expect($scan['result'])->toBe('conflict')->and($scan['message'])->toContain('chauffeur précédent')
        ->and(($this->lastLoader)('C-1'))->toBe($before)->and(($this->loads)('C-1')->count())->toBe(1)
        ->and(collect($this->r->list())->pluck('barcode')->sort()->values()->all())->toBe(['C-1', 'C-2']);
});

it('refuse de livrer un colis resté chez le chauffeur précédent', function (): void {
    $this->r = Restitution::loaded($this);
    $c = $this->r->c;
    $this->r->reassign();
    TourStop::whereKey($c->stop->id)->update(['status' => TourStopStatus::ARRIVED, 'actual_arrival_at' => now()]);

    [$delivered] = $this->r->pushNewcomer([$c->deliver('C-1')]);

    expect($delivered['result'])->toBe('conflict')->and($delivered['message'])->toContain('chauffeur précédent')->and($c->line('C-1')->status)->toBe('loaded');
});

it('laisse une issue : l’ancien restitue, le dépôt confirme et re-prépare, le nouveau charge', function (): void {
    $this->r = Restitution::loaded($this);
    $c = $this->r->c;
    $this->r->reassign();

    [$restituted] = $c->push('driver', [$this->r->restitute('C-1')]);
    [$confirmed, $prepared] = $c->push('depot', [$c->confirm('C-1'), $c->prepare('C-1', 'prepared', 'returned')]);
    [$loaded] = $this->r->pushNewcomer([$c->load('C-1')]);

    expect([$restituted['result'], $confirmed['result'], $prepared['result'], $loaded['result']])->toBe(['accepted', 'accepted', 'accepted', 'accepted'])
        ->and($c->line('C-1')->status)->toBe('loaded');
});

it('laisse une issue sans l’ancien : le dépôt voit le colis et le reprend, même avant le départ', function (): void {
    $this->r = Restitution::loaded($this);
    $c = $this->r->c;
    $c->tour->fresh()->update(['driver_id' => $this->r->newcomer->id, 'status' => TourStatus::PLANNED, 'actual_start_at' => null]);
    expect($c->tour->fresh()->actual_start_at)->toBeNull();

    $served = $c->pull('depot', 'bootstrap', ['scope' => "depot:{$c->depot->id}"])->assertOk()->json('entities.tourReturns');
    [$confirmed, $prepared] = $c->push('depot', [$c->confirm('C-1'), $c->prepare('C-1', 'prepared', 'returned')]);
    [$loaded] = $this->r->pushNewcomer([$c->load('C-1')]);

    expect(collect($served)->firstWhere('id', $c->tour->id)['lines'])->toHaveCount(2)
        ->and([$confirmed['result'], $prepared['result'], $loaded['result']])->toBe(['accepted', 'accepted', 'accepted']);
});

it('même camion : le scan du nouveau chauffeur est le transfert, audité, et l’ancien ne peut plus restituer', function (): void {
    $this->r = Restitution::loaded($this, ['vehicle_id' => Vehicle::factory()->create()->id]);
    $c = $this->r->c;
    $this->r->reassign();
    $former = ($this->lastLoader)('C-1');

    [$scan] = $this->r->pushNewcomer([$c->load('C-1')]);
    [$restituted] = $c->push('driver', [$this->r->restitute('C-1')]);
    $last = ($this->loads)('C-1')->orderByDesc('created_at')->orderByDesc('id')->first();

    expect($scan['result'])->toBe('accepted')->and($last->user_id)->toBe($this->r->newcomer->user_id)
        ->and($last->new_values)->toMatchArray(['transferredFromUserId' => $former, 'tourId' => $c->tour->id])
        ->and($restituted)->toMatchArray(['result' => 'rejected', 'code' => 'not_found'])
        ->and(collect($this->r->list())->pluck('barcode')->all())->toBe(['C-2']);
});

it('même camion : rejouer son propre scan n’écrit rien, et livrer sans transfert reste possible', function (): void {
    $this->r = Restitution::loaded($this, ['vehicle_id' => Vehicle::factory()->create()->id]);
    $c = $this->r->c;
    $this->r->reassign();
    TourStop::whereKey($c->stop->id)->update(['status' => TourStopStatus::ARRIVED, 'actual_arrival_at' => now()]);

    $this->r->pushNewcomer([$c->load('C-1')]);
    $this->r->pushNewcomer([$c->load('C-1')]);
    [$delivered] = $this->r->pushNewcomer([$c->deliver('C-2')]);

    expect(($this->loads)('C-1')->count())->toBe(2)->and($delivered['result'])->toBe('accepted');
});

it('dit au nouveau chauffeur ce qu’il en est de chaque colis : à reprendre dans le même camion, ou resté chez le précédent', function (bool $sameTruck, string $expected): void {
    $this->r = Restitution::loaded($this, $sameTruck ? ['vehicle_id' => Vehicle::factory()->create()->id] : []);
    $c = $this->r->c;
    $mine = fn () => collect($this->withHeaders($this->r->newcomerHeaders)->getJson('/api/v1/mobile/sync/bootstrap?scope=driver')->assertOk()->json('entities.tourPackages'))->pluck('custody', 'package.barcode')->all();
    expect($c->pull('driver', 'bootstrap', ['scope' => 'driver'])->json('entities.tourPackages.0.custody'))->toBeNull();

    $this->r->reassign();
    app('auth')->forgetGuards();

    expect($mine())->toBe(['C-1' => $expected, 'C-2' => $expected]);
})->with(['même camion' => [true, 'transfer'], 'autre camion' => [false, 'stranded']]);

it('relit le dernier chargement par une lecture verrouillante : un instantané ancien ne fait pas foi', function (): void {
    $this->r = Restitution::loaded($this);
    $c = $this->r->c;
    $this->r->reassign();
    $reads = [];
    DB::listen(static function ($query) use (&$reads): void {
        if (str_contains($query->sql, '`audit_logs`') && str_starts_with(ltrim($query->sql), 'select')) {
            $reads[] = $query->sql;
        }
    });
    $locked = static fn (array $sqls): bool => collect($sqls)->contains(static fn (string $sql): bool => str_contains($sql, 'lock in share mode'));

    $c->push('driver', [$this->r->restitute('C-1')]);
    $restitution = $reads;
    $reads = [];
    $this->r->pushNewcomer([$c->load('C-2')]);

    expect($locked($restitution))->toBeTrue()->and($locked($reads))->toBeTrue();
});

it('refuse au nouveau chauffeur de décharger un colis resté chez le précédent, sans rien écrire', function (): void {
    $this->r = Restitution::loaded($this);
    $c = $this->r->c;
    $this->r->reassign();

    [$unloaded] = $this->r->pushNewcomer([$c->unload('C-1')]);

    expect($unloaded['result'])->toBe('conflict')->and($unloaded['message'])->toContain('chauffeur précédent')
        ->and($c->line('C-1')->status)->toBe('loaded')
        ->and(TourReturnLine::where('order_service_package_id', $c->line('C-1')->id)->exists())->toBeFalse();
});

it('ne demande pas au nouveau chauffeur de justifier des colis restés chez le précédent', function (): void {
    $this->r = Restitution::loaded($this);
    $c = $this->r->c;
    $this->r->reassign();

    [$submitted] = $this->r->pushNewcomer([$c->submitReturn()]);

    expect($submitted['result'])->toBe('accepted')
        ->and(AuditLog::where('action', 'tour.return_submitted')->where('entity_id', $c->tour->id)->sole()->new_values['leftInTruck'])->toBe([]);
});

it('ne compte pas à la clôture du nouveau chauffeur les colis restés chez le précédent', function (): void {
    $this->r = Restitution::loaded($this);
    $c = $this->r->c;
    $this->r->reassign();

    $anomalies = TourCompletionAnomalies::of($c->tour->fresh());

    expect($anomalies)->not->toHaveKey('on_truck')->not->toHaveKey('refused')->not->toHaveKey('return_not_submitted');
});

it('à la clôture du retour, le dépôt voit encore un colis resté chez le précédent : il n’a pas été retrouvé', function (): void {
    $this->r = Restitution::loaded($this);
    $c = $this->r->c;
    $this->r->reassign();
    $this->r->pushNewcomer([$c->submitReturn()]);

    [$closed] = $c->push('depot', [$c->closeReturn()]);

    expect($closed['result'])->toBe('rejected')->and($closed['message'] ?? '')->toContain('C-1');
});

it('la carte du nouveau chauffeur ne compte pas les colis restés chez le précédent', function (): void {
    $this->r = Restitution::loaded($this);
    Package::where('barcode', 'C-1')->update(['weight' => 10, 'volume' => 1]);
    Package::where('barcode', 'C-2')->update(['weight' => 20, 'volume' => 2]);
    $this->r->reassign();
    app('auth')->forgetGuards();

    $tours = $this->withHeaders($this->r->newcomerHeaders)->getJson('/api/v1/mobile/sync/bootstrap?scope=driver')->assertOk()->json('entities.tours');

    expect(collect($tours)->firstWhere('id', $this->r->c->tour->id)['card'])->toMatchArray(['weightKg' => null, 'volumeM3' => null]);
});
