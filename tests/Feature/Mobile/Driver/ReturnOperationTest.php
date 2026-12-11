<?php

use App\Modules\Audit\Models\AuditLog;
use App\Modules\Documents\Models\DocumentLink;
use App\Modules\Tours\Enums\TourStatus;
use App\Modules\Tours\Models\TourReturn;
use App\Modules\Tours\Models\TourReturnLine;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\Support\DriverLoading;
use Tests\Support\MobileUsers;

/**
 * `tour.package.unload` : au retour, le chauffeur scanne chaque colis qu'il
 * décharge au dépôt (état, motif, photos). Un colis livré ou jamais chargé ne
 * se décharge pas ; un rejeu ne double rien ; l'état ne régresse jamais.
 */
beforeEach(function (): void {
    Storage::fake('local');
    $this->seed();
    $this->s = DriverLoading::scenario();
    $this->s->tour->update(['status' => TourStatus::IN_PROGRESS]);
    $this->headers = MobileUsers::headers($this, 'chauffeur@depot.test');
    $this->unload = fn (array $payload = [], $tour = null): array => DriverLoading::operation('tour.package.unload', $tour ?? $this->s->tour, ['packageBarcode' => 'B-1', 'condition' => 'ok', ...$payload]);
    $this->push = fn (array $operations): array => $this->withHeaders($this->headers)
        ->postJson('/api/v1/mobile/sync/operations', ['protocol' => 1, 'operations' => $operations])->assertOk()->json('results');
    // Chargé comme sur le terrain : par l'opération, qui dit sur quelle tournée.
    ($this->push)([DriverLoading::operation('tour.package.load', $this->s->tour, ['packageBarcode' => 'B-1'])]);
});

it('décharge un colis encore dans le camion : déchargé, à confirmer par le dépôt', function (string $status): void {
    ($this->s->line)('B-1')->forceFill(['status' => $status])->save();

    [$result] = ($this->push)([($this->unload)()]);
    $line = TourReturnLine::sole();
    $audit = AuditLog::where('action', 'order_service_package.unloaded')->sole();

    expect($result['result'])->toBe('accepted')->and($result['data']['preparation'])->toBe('unloaded')
        ->and(($this->s->line)('B-1')->status)->toBe('unloaded')
        ->and(TourReturn::sole()->only(['tour_id', 'depot_id', 'submitted_at']))->toBe(['tour_id' => $this->s->tour->id, 'depot_id' => $this->s->tour->depot_id, 'submitted_at' => null])
        ->and($line->only(['order_service_package_id', 'unload_condition', 'confirmed_at']))->toBe(['order_service_package_id' => ($this->s->line)('B-1')->id, 'unload_condition' => 'ok', 'confirmed_at' => null])
        ->and($line->unloaded_at)->not->toBeNull()->and($line->unloaded_by)->not->toBeNull()
        ->and($line->unloaded_at_device?->utc()->toIso8601String())->toBe('2026-10-31T06:42:00+00:00')
        ->and($audit->old_values)->toBe(['status' => $status])
        ->and($audit->new_values)->toMatchArray(['status' => 'unloaded', 'tourId' => $this->s->tour->id, 'condition' => 'ok']);
})->with(['loaded', 'refused', 'not_delivered']);

it('ne double rien au rejeu, ni au second scan du même colis', function (): void {
    $operation = ($this->unload)();

    [$first] = ($this->push)([$operation]);
    [$replay] = ($this->push)([$operation]);
    [$again] = ($this->push)([($this->unload)(['condition' => 'damaged', 'reason' => 'Coin enfoncé'])]);

    expect($first['result'])->toBe('accepted')->and($replay)->toEqual($first)->and($again['result'])->toBe('accepted')
        ->and(TourReturn::count())->toBe(1)->and(TourReturnLine::count())->toBe(1)
        ->and(TourReturnLine::sole()->unload_condition)->toBe('ok')
        ->and(AuditLog::where('action', 'order_service_package.unloaded')->count())->toBe(1);
});

it('ne décharge ni un colis livré ni un colis jamais chargé', function (): void {
    ($this->s->line)('B-1')->forceFill(['status' => 'delivered'])->save();

    [$delivered] = ($this->push)([($this->unload)()]);
    [$neverLoaded] = ($this->push)([($this->unload)(['packageBarcode' => 'B-2'])]);

    expect($delivered['result'])->toBe('conflict')->and($delivered['message'])->toContain('livré')
        ->and($delivered['current']['preparation'])->toBe('delivered')
        ->and($neverLoaded['result'])->toBe('conflict')->and($neverLoaded['message'])->toContain('jamais été chargé')
        ->and(($this->s->line)('B-1')->status)->toBe('delivered')->and(($this->s->line)('B-2')->status)->toBe('pending')
        ->and(TourReturnLine::count())->toBe(0);
});

it('ne connaît pas le colis de la tournée d’un autre chauffeur', function (): void {
    [$theirs] = ($this->push)([($this->unload)(['packageBarcode' => 'F-1'], $this->s->other)]);
    [$foreign] = ($this->push)([($this->unload)(['packageBarcode' => 'F-1'])]);

    expect($theirs['code'])->toBe('not_found')->and($foreign['code'])->toBe('not_found')->and(TourReturn::count())->toBe(0);
});

it('exige un motif pour un colis endommagé, et un état configuré', function (): void {
    [$noReason] = ($this->push)([($this->unload)(['condition' => 'damaged'])]);
    [$unknown] = ($this->push)([($this->unload)(['condition' => 'mouillé'])]);
    [$damaged] = ($this->push)([($this->unload)(['condition' => 'damaged', 'reason' => 'Coin enfoncé'])]);

    expect($noReason['code'])->toBe('invalid')->and($unknown['code'])->toBe('invalid')->and($damaged['result'])->toBe('accepted')
        ->and(TourReturnLine::sole()->only(['unload_condition', 'unload_reason']))->toBe(['unload_condition' => 'damaged', 'unload_reason' => 'Coin enfoncé']);
});

it('refuse d’un bloc un déchargement dont la photo manque au serveur (l’appareil la retient jusqu’à l’envoi)', function (): void {
    [$result] = ($this->push)([($this->unload)(['photoSha256s' => [str_repeat('c', 64)]])]);

    expect($result['code'])->toBe('invalid')->and(($this->s->line)('B-1')->status)->toBe('loaded')
        ->and(TourReturn::count())->toBe(0)->and(TourReturnLine::count())->toBe(0);
});

it('rattache la photo du déchargement à sa ligne de retour', function (): void {
    $file = UploadedFile::fake()->image('coin.jpg', 30, 30);
    $sha = hash_file('sha256', $file->getRealPath());
    $this->withHeaders($this->headers + ['Accept' => 'application/json'])->post('/api/v1/mobile/sync/media', ['file' => $file, 'sha256' => $sha, 'operationId' => (string) Str::uuid()])->assertCreated();
    app('auth')->forgetGuards();

    [$result] = ($this->push)([($this->unload)(['condition' => 'damaged', 'reason' => 'Coin enfoncé', 'photoSha256s' => [$sha]])]);

    expect($result['result'])->toBe('accepted')
        ->and(DocumentLink::where('entity_type', 'tour_return_line')->where('entity_id', TourReturnLine::sole()->id)->count())->toBe(1)
        ->and(AuditLog::where('action', 'tour_return_line.photo_linked')->count())->toBe(1);
});

it('ne fait pas régresser un colis déjà retourné au dépôt : le scan tardif est noté, l’état reste', function (): void {
    ($this->s->line)('B-1')->forceFill(['status' => 'returned'])->save();

    [$result] = ($this->push)([($this->unload)()]);

    expect($result['result'])->toBe('accepted')->and(($this->s->line)('B-1')->status)->toBe('returned')
        ->and(TourReturnLine::sole()->unload_condition)->toBe('ok')
        ->and(AuditLog::where('action', 'order_service_package.unloaded')->sole()->new_values)->toMatchArray(['status' => 'returned', 'late' => true]);
});
