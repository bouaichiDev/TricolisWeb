<?php

use App\Modules\Packages\Labels\ZplLabel;

/**
 * ZPL : `>` ouvre une commande de sous-jeu dans le champ d'un `^BC` (`>5`,
 * `>:`…) ; il s'écrit `><`. La largeur de module (`^BY`) suit la longueur du
 * code pour qu'il tienne dans l'étiquette.
 */
$row = fn (string $barcode): array => [
    'barcode' => $barcode, 'reference' => null, 'description' => null, 'locationCode' => 'A-01', 'reception' => null,
    'order' => ['number' => 'CMD-1', 'customer' => ['code' => 'ikea', 'name' => 'IKEA']],
];

it('échappe > dans le code-barres', function () use ($row): void {
    expect((new ZplLabel)->render($row('A>5')))->toContain('^BCN,200,Y,N,N^FH_^FDA><5^FS');
});

it('réduit la largeur de module pour un code long', function () use ($row): void {
    expect((new ZplLabel)->render($row('B-1')))->toContain('^BY3')
        ->and((new ZplLabel)->render($row(str_repeat('X', 40))))->toContain('^BY1');
});
