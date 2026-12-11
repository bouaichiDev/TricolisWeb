<?php

use App\Modules\Fleet\Models\Vehicle;
use App\Modules\Tours\Enums\TourStatus;
use App\Modules\Tours\Enums\TourStopStatus;
use App\Modules\Tours\Models\TourReturn;
use App\Modules\Tours\Models\TourReturnLine;
use App\Modules\Tours\Models\TourStop;
use App\Modules\Tours\Services\TourCompletionAnomalies;
use Tests\Support\Mobile\Restitution;

/**
 * Une restitution crée un retour sur une tournée qui continue, sans que son chauffeur courant ait rien commencé : le dépôt n'attend
 * que ce qui a été rendu, ne reprend pas ce qui est en cours de livraison, et le chauffeur courant n'a rien à déclarer pour autant.
 */
beforeEach(function (): void {
    $this->seed();
    // Même camion : le nouveau chauffeur a repris C-2, l'ancien a rendu C-1.
    $this->r = Restitution::loaded($this, ['vehicle_id' => Vehicle::factory()->create()->id]);
    $this->c = $this->r->c;
    $this->r->reassign();
    $this->r->pushNewcomer([$this->c->load('C-2')]);
    $this->c->push('driver', [$this->r->restitute('C-1')]);
    $this->barcodes = function (): array {
        $returns = $this->c->pull('depot', 'bootstrap', ['scope' => "depot:{$this->c->depot->id}"])->assertOk()->json('entities.tourReturns');

        return collect(collect($returns)->firstWhere('id', $this->c->tour->id)['lines'] ?? [])->pluck('barcode')->all();
    };
    $this->driverRow = function (): array {
        app('auth')->forgetGuards();

        return collect($this->withHeaders($this->r->newcomerHeaders)->getJson('/api/v1/mobile/sync/bootstrap?scope=driver')->assertOk()->json('entities.tours'))->firstWhere('id', $this->c->tour->id);
    };
});

it('ne sert au dépôt que ce qui a été rendu, tant que la tournée continue', function (): void {
    expect(($this->barcodes)())->toBe(['C-1']);
});

it('refuse de confirmer un colis chargé par le chauffeur courant, confirme ce qui a été rendu', function (): void {
    [$kept, $back] = $this->c->push('depot', [$this->c->confirm('C-2'), $this->c->confirm('C-1')]);

    expect($kept['result'])->toBe('conflict')->and($kept['message'])->toContain('en cours')->and($this->c->line('C-2')->status)->toBe('loaded')
        ->and($back['result'])->toBe('accepted')->and($this->c->line('C-1')->status)->toBe('returned');
});

it('sert de nouveau tout le camion quand le chauffeur courant commence son retour, ou que la tournée finit', function (string $how): void {
    match ($how) {
        'scan' => $this->r->pushNewcomer([$this->c->unload('C-2')]),
        'déclaration' => $this->r->pushNewcomer([$this->c->operation('tour.return.submit', ['reason' => 'Fin de journée'])]),
        'terminée' => $this->c->tour->update(['status' => TourStatus::COMPLETED]),
    };

    expect(($this->barcodes)())->toBe(['C-1', 'C-2']);
})->with(['scan', 'déclaration', 'terminée']);

it('ne reproche pas au chauffeur courant un retour qu’il n’a pas commencé', function (): void {
    TourStop::whereKey($this->c->stop->id)->update(['status' => TourStopStatus::ARRIVED, 'actual_arrival_at' => now()]);
    $this->r->pushNewcomer([$this->c->deliver('C-2')]);

    expect(TourCompletionAnomalies::of($this->c->tour->fresh()))->not->toHaveKey('return_not_submitted')
        ->and(($this->driverRow)()['return'])->toBeNull();
});

it('lui reproche toujours les colis qu’il garde', function (): void {
    expect(TourCompletionAnomalies::of($this->c->tour->fresh()))->toHaveKeys(['on_truck', 'return_not_submitted']);
});

it('lui rend son retour une fois commencé', function (): void {
    $this->r->pushNewcomer([$this->c->unload('C-2')]);

    expect(($this->driverRow)()['return'])->not->toBeNull()
        ->and(TourCompletionAnomalies::of($this->c->tour->fresh()))->toHaveKey('return_not_submitted');
});

it('refuse de confirmer un colis chargé sur une tournée pas encore partie, même sans restitution : il part, il ne revient pas', function (): void {
    $c = $this->c;
    // Le scan de l'ancien chauffeur retiré : seule la règle du départ peut refuser.
    TourReturnLine::query()->delete();
    TourReturn::query()->delete();
    $c->tour->fresh()->update(['status' => TourStatus::PLANNED, 'actual_start_at' => null]);
    expect($c->tour->fresh()->actual_start_at)->toBeNull();

    [$confirm] = $c->push('depot', [$c->confirm('C-2')]);
    [$unload] = $this->r->pushNewcomer([$c->unload('C-2')]);
    [$after] = $c->push('depot', [$c->confirm('C-2')]);

    expect($confirm['result'])->toBe('conflict')->and($unload['result'])->toBe('accepted')->and($after['result'])->toBe('accepted')->and($c->line('C-2')->status)->toBe('returned');
});
