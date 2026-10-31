<?php

use App\Modules\Statuses\Models\Status;
use App\Modules\Statuses\Models\StatusTransition;

/**
 * La configuration initiale du cycle de vie des services, à valider avant
 * activation : la commande montre ce qu'elle créerait, ne crée rien sans
 * `--apply`, n'emploie que des codes existants, et ne refait rien.
 */
beforeEach(function (): void {
    $this->seed();
    $this->transitions = fn (): int => StatusTransition::whereIn('from_status_id', Status::where('source', 'order_service')->select('id'))->count();
});

it('montre la proposition sans rien créer', function (): void {
    $this->artisan('tricolis:service-lifecycle')
        ->expectsOutputToContain('planned → in_progress')
        ->expectsOutputToContain('Rien n’a été créé')
        ->assertSuccessful();

    expect(($this->transitions)())->toBe(0);
});

it('crée les transitions validées avec --apply, une seule fois', function (): void {
    $this->artisan('tricolis:service-lifecycle', ['--apply' => true])->assertSuccessful();
    $this->artisan('tricolis:service-lifecycle', ['--apply' => true])->assertSuccessful();

    expect(($this->transitions)())->toBe(6);
});

it('refuse une proposition qui nomme un code absent du référentiel', function (): void {
    config(['mobile.driver.service_lifecycle' => ['planned' => ['livre_inexistant']]]);

    $this->artisan('tricolis:service-lifecycle', ['--apply' => true])->assertFailed();

    expect(($this->transitions)())->toBe(0);
});
