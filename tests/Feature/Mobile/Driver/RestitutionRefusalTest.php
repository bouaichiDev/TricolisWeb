<?php

use App\Modules\Audit\Models\AuditLog;
use App\Modules\Drivers\Models\Driver;
use App\Modules\Organizations\Models\Organization;
use App\Modules\Tours\Enums\TourStatus;
use App\Modules\Tours\Models\TourReturn;
use App\Modules\Tours\Models\TourReturnLine;
use Illuminate\Support\Facades\Storage;
use Tests\Support\Mobile\Restitution;
use Tests\Support\MobileTours;

/**
 * Ce que la restitution refuse : seul le fait côté serveur (le dernier chargement audité, son auteur, sa tournée)
 * l'autorise, jamais ce que dit l'appareil. Refusée, elle n'écrit rien de métier ; acceptée, elle n'ouvre rien d'autre.
 */
beforeEach(function (): void {
    Storage::fake('local');
    $this->seed();
    $this->r = Restitution::loaded($this);
    $this->c = $this->r->c;
    $this->nothingWritten = function (string $status = 'loaded', string $barcode = 'C-1'): void {
        expect($this->c->line($barcode)->status)->toBe($status)
            ->and(AuditLog::where('action', 'order_service_package.restituted')->count())->toBe(0);
    };
});

it('ne connaît pas un colis qu’il n’a pas chargé, même sur sa propre tournée', function (): void {
    $this->r->reassign();
    // Le nouveau chauffeur n'a chargé ni C-1, ni C-2 : la tournée a beau être la sienne, la restitution n'est pas pour lui.
    [$byBarcode, $byId] = $this->r->pushNewcomer([
        $this->r->restitute('C-1'),
        $this->c->operation('tour.package.restitute', ['servicePackageId' => $this->c->line('C-1')->id, 'condition' => 'ok']),
    ]);

    expect($byBarcode)->toMatchArray(['result' => 'rejected', 'code' => 'not_found'])->and($byId)->toMatchArray(['result' => 'rejected', 'code' => 'not_found']);
    ($this->nothingWritten)();
});

it('ne prend ni une autre tournée que celle du chargement, ni une tournée inconnue', function (): void {
    $this->r->reassign();
    $elsewhere = MobileTours::tour($this->c->depot, 'T-AILLEURS', ['driver_id' => Driver::factory()->forOrganization($this->c->org)->create()->id]);
    $wrong = $this->r->restitute('C-1');
    $wrong['payload']['tourId'] = $elsewhere->id;
    $unknown = $this->r->restitute('C-1');
    $unknown['payload']['tourId'] = '01JZZZZZZZZZZZZZZZZZZZZZZZ';

    [$wrongTour, $unknownTour] = $this->c->push('driver', [$wrong, $unknown]);

    expect($wrongTour)->toMatchArray(['result' => 'rejected', 'code' => 'not_found'])->and($unknownTour)->toMatchArray(['result' => 'rejected', 'code' => 'not_found']);
    ($this->nothingWritten)();
});

it('refuse une tournée qui n’a pas changé de chauffeur : le déchargement ordinaire fait foi', function (): void {
    [$result] = $this->c->push('driver', [$this->r->restitute('C-1')]);

    expect($result['result'])->toBe('conflict')->and($result['current']['status'])->toBe('loaded');
    ($this->nothingWritten)();
});

it('refuse un colis rechargé par le nouveau chauffeur : le dernier chargement n’est plus le sien', function (): void {
    $c = $this->c;
    $this->r->reassign();
    $queued = $this->r->restitute('C-1');
    $c->push('depot', [$c->confirm('C-1'), $c->prepare('C-1', 'prepared', 'returned')]);
    $this->r->pushNewcomer([$c->load('C-1')]);

    [$result] = $c->push('driver', [$queued]);

    expect($result)->toMatchArray(['result' => 'rejected', 'code' => 'not_found'])
        ->and(collect($this->r->list())->pluck('barcode')->all())->toBe(['C-2']);
    ($this->nothingWritten)();
});

it('refuse en conflit un colis déjà livré, retourné ou déchargé, avec les seuls champs du contrat', function (string $status): void {
    $this->r->reassign();
    $this->c->line('C-1')->forceFill(['status' => $status])->save();

    [$result] = $this->c->push('driver', [$this->r->restitute('C-1')]);

    expect($result['result'])->toBe('conflict')->and($result['current']['status'])->toBe($status)
        ->and(array_keys($result['current']))->toBe(['id', 'servicePackageId', 'packageId', 'barcode', 'aliases', 'tourId', 'tourNumber', 'loadedAt', 'status'])
        ->and(TourReturnLine::count())->toBe(0)->and(TourReturn::count())->toBe(0)
        ->and(collect($this->r->list())->pluck('barcode')->all())->toBe(['C-2']);
    ($this->nothingWritten)($status);
})->with(['delivered', 'returned', 'unloaded']);

it('ne sert ni n’accepte rien d’une autre organisation', function (): void {
    $this->r->reassign();
    // Le chargement audité de C-1, puis la tournée de C-2, passent à une autre organisation : ils n'existent plus dans celle-ci.
    $foreign = Organization::factory()->create();
    AuditLog::where('action', 'order_service_package.loaded')->where('entity_id', $this->c->line('C-1')->id)->update(['organization_id' => $foreign->id]);
    expect(collect($this->r->list())->pluck('barcode')->all())->toBe(['C-2']);

    [$line] = $this->c->push('driver', [$this->r->restitute('C-1')]);
    expect($line)->toMatchArray(['result' => 'rejected', 'code' => 'not_found']);

    $this->c->tour->forceFill(['organization_id' => $foreign->id])->save();
    [$other] = $this->c->push('driver', [$this->r->restitute('C-2')]);

    expect($other)->toMatchArray(['result' => 'rejected', 'code' => 'not_found'])->and($this->r->list())->toBe([]);
    ($this->nothingWritten)('loaded', 'C-2');
});

it('refuse un compte sans fiche chauffeur', function (): void {
    $this->r->reassign();

    [$result] = $this->c->push('depot', [$this->r->restitute('C-1')]);

    expect($result)->toMatchArray(['result' => 'rejected', 'code' => 'forbidden']);
    ($this->nothingWritten)();
});

it('n’ouvre ni la tournée, ni ses arrêts, ni ses autres colis, ni la livraison, ni la preuve', function (): void {
    $c = $this->c;
    $this->r->reassign();
    [$restituted] = $c->push('driver', [$this->r->restitute('C-1')]);
    $audits = AuditLog::where('action', '!=', 'mobile_operation.rejected')->count();

    $results = $c->push('driver', [
        $c->arrive(), $c->deliver('C-2'), $c->proof(), $c->closeService(), $c->completeStop(), $c->unload('C-2'), $c->load('C-2'), $c->submitReturn(),
        $c->operation('tour.service.start', ['orderServiceId' => $c->service->id]), $c->operation('tour.complete', ['reason' => 'Fini']),
    ]);
    $snapshot = $c->pull('driver', 'bootstrap', ['scope' => 'driver'])->assertOk()->json('entities');

    expect($restituted['result'])->toBe('accepted')->and(array_values(array_unique(array_column($results, 'code'))))->toBe(['not_found'])
        ->and($c->line('C-2')->status)->toBe('loaded')->and($c->tour->fresh()->status)->toBe(TourStatus::IN_PROGRESS)
        ->and(AuditLog::where('action', '!=', 'mobile_operation.rejected')->count())->toBe($audits)
        ->and($snapshot['tours'])->toBe([])->and($snapshot['tourStops'])->toBe([])->and($snapshot['tourPackages'])->toBe([]);
});

it('garde à l’audit la trace minimisée d’une restitution refusée', function (): void {
    $this->r->reassign();
    $operation = $this->r->restitute('C-1', ['condition' => 'damaged', 'reason' => 'Coin enfoncé', 'photoSha256s' => [str_repeat('b', 64)], 'token' => 'jeton-secret']);

    [$result] = $this->c->push('driver', [$operation]);
    $evidence = AuditLog::where('action', 'mobile_operation.rejected')->sole();

    expect($result)->toMatchArray(['result' => 'rejected', 'code' => 'invalid'])
        ->and($evidence->new_values['type'])->toBe('tour.package.restitute')->and($evidence->new_values['tourId'])->toBe($this->c->tour->id)
        ->and($evidence->new_values['fields'])->toEqual(['packageBarcode' => 'C-1', 'condition' => 'damaged', 'reason' => 'Coin enfoncé'])
        ->and($evidence->new_values['media'])->toEqual(['photos' => 1])
        ->and(json_encode($evidence->new_values))->not->toContain('bbbb')->not->toContain('jeton-secret');
});
