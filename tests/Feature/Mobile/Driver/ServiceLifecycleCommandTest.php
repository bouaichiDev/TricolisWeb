<?php

use App\Modules\Statuses\Models\Status;
use App\Modules\Statuses\Models\StatusTransition;

/**
 * Le cycle de vie validé des services : la commande montre ce qui manque, ne
 * crée rien sans `--apply`, n'emploie que des codes existants, ne refait rien ;
 * le seeder l'applique (environnements neufs et de test).
 */
beforeEach(function (): void {
    $this->seed();
    $this->transitions = fn (): int => StatusTransition::whereIn('from_status_id', Status::where('source', 'order_service')->select('id'))->count();
});

it('est appliqué par le seeder : 7 transitions, motif exigé pour échec et client absent', function (): void {
    expect(($this->transitions)())->toBe(7)
        ->and(Status::where('source', 'order_service')->where('requires_reason', true)->pluck('code')->sort()->values()->all())->toBe(['customer_no_response', 'failed']);
});

it('montre ce qui manque sans rien créer, puis le crée avec --apply, une seule fois', function (): void {
    StatusTransition::whereIn('from_status_id', Status::where('source', 'order_service')->select('id'))->delete();

    $this->artisan('tricolis:service-lifecycle')->expectsOutputToContain('planned → completed : à créer')->expectsOutputToContain('Rien n’a été créé')->assertSuccessful();
    expect(($this->transitions)())->toBe(0);

    $this->artisan('tricolis:service-lifecycle', ['--apply' => true])->assertSuccessful();
    $this->artisan('tricolis:service-lifecycle', ['--apply' => true])->expectsOutputToContain('0 changement(s)')->assertSuccessful();
    expect(($this->transitions)())->toBe(7);
});

it('ne retire ni ne réécrit une transition décidée à l’écran', function (): void {
    $from = Status::where('source', 'order_service')->where('code', 'completed')->sole();
    $to = Status::where('source', 'order_service')->where('code', 'invoiced')->sole();
    StatusTransition::create(['from_status_id' => $from->id, 'to_status_id' => $to->id, 'is_manual' => false]);

    $this->artisan('tricolis:service-lifecycle', ['--apply' => true])->assertSuccessful();

    expect(($this->transitions)())->toBe(8);
});

it('refuse une proposition qui nomme un code absent du référentiel', function (): void {
    config(['mobile.driver.service_lifecycle' => ['planned' => ['livre_inexistant']]]);

    $this->artisan('tricolis:service-lifecycle', ['--apply' => true])->assertFailed();

    expect(($this->transitions)())->toBe(7);
});
