<?php

use App\Modules\DeliveryNotes\Services\DeliveryNoteContents;
use App\Modules\Orders\Models\OrderService;
use Tests\Support\DriverLoading;

/**
 * Le bon de livraison imprime l'état d'un colis (`packages.status`) : un
 * libellé du référentiel, jamais un code — « déchargé » et « retourné » compris.
 */
beforeEach(function (): void {
    $this->seed();
    $this->s = DriverLoading::scenario();
    $this->statusOf = fn (string $code): ?string => collect(app(DeliveryNoteContents::class)->packages(OrderService::findOrFail(($this->s->line)('B-1')->order_service_id)))
        ->firstWhere('barcode', $code)['status'];
});

it('imprime le libellé de l’état du colis', function (string $status, string $label): void {
    ($this->s->line)('B-1')->forceFill(['status' => $status])->save();

    expect(($this->statusOf)('B-1'))->toBe($label);
})->with([
    ['unloaded', 'Déchargé, à confirmer'], ['returned', 'Retourné au dépôt'], ['delivered', 'Livré'],
]);

it('garde un code inconnu du référentiel plutôt que de ne rien imprimer', function (): void {
    ($this->s->line)('B-1')->forceFill(['status' => 'code_maison'])->save();

    expect(($this->statusOf)('B-1'))->toBe('code_maison');
});
