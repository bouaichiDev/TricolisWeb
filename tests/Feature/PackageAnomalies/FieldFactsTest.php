<?php

use App\Modules\Audit\Models\AuditLog;
use App\Modules\PackageAnomalies\Models\PackageAnomaly;
use App\Modules\Stock\Models\StockAdjustmentRequest;
use App\Modules\Tours\Enums\TourStopStatus;
use App\Modules\Tours\Models\TourStop;
use Illuminate\Support\Carbon;
use Tests\Support\DriverLoading;
use Tests\Support\PackageAnomalies;
use Tests\Support\StockAdjustments;

/**
 * Les faits du terrain priment : un chargement scanné hors ligne avant l'ouverture de l'anomalie
 * a eu lieu, et il explique l'anomalie (une note le dit). L'heure de l'appareil n'est pas une autorisation : elle
 * ne compte que si l'écart d'horloge est connu (`sentAtDevice`) et qu'elle suit le dernier passage à « prêt ».
 * Un colis régularisé ne repart jamais sur la foi d'une heure. Un colis livré ne se régularise pas : il se résout « retrouvé ».
 */
beforeEach(function (): void {
    $this->seed();
    Carbon::setTestNow(now()->startOfSecond());
    $this->s = PackageAnomalies::scenario($this);
    $this->b1 = ($this->s->package)('B-1');
    $this->load = fn (?Carbon $when, array $extra = []) => [...DriverLoading::operation('tour.package.load', $this->s->tour, ['packageBarcode' => 'B-1']), 'occurredAtDevice' => $when?->toIso8601String(), ...$extra];
    $this->push = function (array $operation, bool $clockKnown = true): array {
        app('auth')->forgetGuards();

        return $this->withHeaders($this->s->headers['driver'])->postJson('/api/v1/mobile/sync/operations', [
            'protocol' => 1, 'operations' => [$operation], ...($clockKnown ? ['sentAtDevice' => now()->toIso8601String()] : []),
        ])->assertOk()->json('results.0');
    };
    // Préparé une heure plus tôt, par la vraie opération : le passage à « prêt » est audité.
    ($this->s->line)('B-1')->update(['status' => 'pending']);
    Carbon::setTestNow(now()->subHour());
    [$prepared] = PackageAnomalies::operation($this, $this->s, 'depot', 'tour.package.prepare', ['packageBarcode' => 'B-1', 'status' => 'prepared', 'expectedStatus' => 'pending']);
    expect($prepared['result'])->toBe('accepted');
    Carbon::setTestNow(now()->addHour());
});

it('accepte un chargement antérieur à l’ouverture de l’anomalie, et le note sur elle', function (): void {
    $id = PackageAnomalies::openManual($this->b1);
    $version = PackageAnomaly::findOrFail($id)->version;

    $result = ($this->push)(($this->load)(now()->subMinutes(10)));

    $anomaly = PackageAnomaly::findOrFail($id);
    expect($result['result'])->toBe('accepted')->and(($this->s->line)('B-1')->status)->toBe('loaded')
        ->and($anomaly->status)->toBe('open')->and($anomaly->version)->toBe($version + 1)
        ->and($anomaly->notes()->sole()->note)->toContain('T-MOI')->toContain('avant l’ouverture')
        ->and(AuditLog::where('action', 'package_anomaly.note_added')->sole()->new_values)->toMatchArray(['origin' => 'field']);
});

it('refuse un colis régularisé, même antidaté : la sortie du stock est actée, seul un responsable le remet en circulation', function (): void {
    $id = PackageAnomalies::openManual($this->b1);
    PackageAnomalies::note($id);
    PackageAnomalies::regularize($id)->assertOk()->assertJsonPath('data.status.code', 'regularized');
    $notes = PackageAnomaly::findOrFail($id)->notes()->count();

    $result = ($this->push)(($this->load)(now()->subMinutes(10)));

    $anomaly = PackageAnomaly::findOrFail($id);
    expect($result['result'])->toBe('conflict')->and($result['message'])->toContain('responsable')->and(($this->s->line)('B-1')->status)->toBe('prepared')
        ->and($anomaly->status)->toBe('regularized')->and($anomaly->notes()->count())->toBe($notes);
});

it('refuse une heure antidatée sans écart d’horloge connu : rien ne permet de la juger', function (): void {
    $id = PackageAnomalies::openManual($this->b1);

    $result = ($this->push)(($this->load)(now()->subMinutes(10)), false);

    expect($result['result'])->toBe('conflict')->and(($this->s->line)('B-1')->status)->toBe('prepared')->and(PackageAnomaly::findOrFail($id)->notes()->count())->toBe(0);
});

it('refuse une heure antérieure au dernier passage à « prêt » : le colis ne pouvait pas être chargé', function (): void {
    $id = PackageAnomalies::openManual($this->b1);

    $result = ($this->push)(($this->load)(now()->subHours(2)));

    expect($result['result'])->toBe('conflict')->and(($this->s->line)('B-1')->status)->toBe('prepared')->and(PackageAnomaly::findOrFail($id)->notes()->count())->toBe(0);
});

it('doit précéder tout ce qui retient le colis : la plus ancienne anomalie décide', function (): void {
    PackageAnomalies::openManual($this->b1);
    Carbon::setTestNow(now()->addHour());
    config(['package_anomalies.blocks_circulation_types' => ['missing', 'damaged', 'reappeared']]);
    PackageAnomalies::openManual($this->b1, 'damaged');

    $result = ($this->push)(($this->load)(now()->subMinutes(10)));

    expect($result['result'])->toBe('conflict')->and(($this->s->line)('B-1')->status)->toBe('prepared');
});

it('refuse un chargement postérieur, avec un message qui dit pourquoi', function (): void {
    PackageAnomalies::openManual($this->b1);

    $result = ($this->push)(($this->load)(now()->addMinute()));

    expect($result['result'])->toBe('conflict')->and($result['message'])->toContain('anomalie')
        ->and(($this->s->line)('B-1')->status)->toBe('prepared')->and(PackageAnomaly::sole()->notes()->count())->toBe(0);
});

it('refuse sans heure d’appareil plausible, ou trop ancienne : rien ne dit qu’il précède', function (): void {
    PackageAnomalies::openManual($this->b1);

    expect(($this->push)(($this->load)(null))['result'])->toBe('conflict')
        ->and(($this->push)(($this->load)(now()->subDays((int) config('mobile.driver.max_offline_days') + 1)))['result'])->toBe('conflict')
        ->and(($this->s->line)('B-1')->status)->toBe('prepared');
});

it('corrige une horloge connue fausse : un chargement postérieur ne passe pas pour antérieur', function (): void {
    PackageAnomalies::openManual($this->b1);
    app('auth')->forgetGuards();

    $response = $this->withHeaders($this->s->headers['driver'])->postJson('/api/v1/mobile/sync/operations', [
        'protocol' => 1, 'operations' => [($this->load)(now()->subMinutes(10))], 'sentAtDevice' => now()->subHours(2)->toIso8601String(),
    ])->assertOk()->json('results.0');

    expect($response['result'])->toBe('conflict');
});

it('l’anomalie s’explique : le chauffeur livre, une note le dit, et la régularisation est refusée', function (): void {
    $id = PackageAnomalies::openManual($this->b1);
    ($this->push)(($this->load)(now()->subMinutes(10)));
    TourStop::where('tour_id', $this->s->tour->id)->update(['status' => TourStopStatus::ARRIVED, 'actual_arrival_at' => now()]);
    PackageAnomalies::note($id);

    $delivered = PackageAnomalies::operation($this, $this->s, 'driver', 'tour.package.deliver', ['packageBarcode' => 'B-1', 'status' => 'delivered'])[0];

    $notes = PackageAnomaly::findOrFail($id)->notes()->pluck('note');
    expect($delivered['result'])->toBe('accepted')->and($notes->contains(fn (string $note) => str_contains($note, 'livré')))->toBeTrue();

    $link = PackageAnomalies::linkToStock($this->b1, '2', '10');
    PackageAnomalies::regularize($id)->assertStatus(409)->assertJsonPath('message', 'Ce colis a été livré : il ne se régularise pas, confirmez-le retrouvé.');
    PackageAnomalies::admin()->getJson("/api/v1/package-anomalies/{$id}")->assertOk()
        ->assertJsonPath('data.regularizeEffect.refusal', 'Ce colis a été livré : il ne se régularise pas, confirmez-le retrouvé.');

    expect(StockAdjustmentRequest::count())->toBe(0)->and(StockAdjustments::balance($link->item, $link->location))->toBe('10.000');
    PackageAnomalies::admin()->postJson("/api/v1/package-anomalies/{$id}/found", ['reason' => 'Livré, preuve reçue'])->assertOk()->assertJsonPath('data.status.code', 'found');
});

it('une livraison sans anomalie ouverte n’écrit aucune note', function (): void {
    ($this->push)(($this->load)(now()));
    TourStop::where('tour_id', $this->s->tour->id)->update(['status' => TourStopStatus::ARRIVED, 'actual_arrival_at' => now()]);

    PackageAnomalies::operation($this, $this->s, 'driver', 'tour.package.deliver', ['packageBarcode' => 'B-1', 'status' => 'delivered']);

    expect(AuditLog::where('action', 'package_anomaly.note_added')->count())->toBe(0);
});

it('une demande en attente ne s’approuve plus une fois le colis livré', function (): void {
    $link = PackageAnomalies::linkToStock($this->b1, '2', '10');
    $anomaly = PackageAnomalies::investigated($this, $this->s);
    PackageAnomalies::regularize($anomaly->id)->assertOk();
    ($this->s->line)('B-1')->forceFill(['status' => 'delivered'])->save();

    StockAdjustments::approve(StockAdjustmentRequest::sole())->assertStatus(409);

    expect(StockAdjustments::balance($link->item, $link->location))->toBe('10.000');
});
