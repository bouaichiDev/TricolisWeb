<?php

use App\Modules\Packages\Labels\Code128;

/**
 * Code 128, jeu B : départ 104, valeurs (code ASCII - 32), somme de contrôle
 * (104 + Σ valeur × rang) mod 103, arrêt 106.
 */
it('encode en jeu B avec sa somme de contrôle', function (): void {
    // A = 33, B = 34 : (104 + 33×1 + 34×2) mod 103 = 102.
    expect(Code128::symbols('AB'))->toBe([104, 33, 34, 102, 106]);
});

it('dessine départ, données, contrôle et arrêt en modules', function (): void {
    $modules = Code128::modules('AB');

    expect($modules)->toStartWith('11010010000')
        ->and(substr($modules, 11, 11))->toBe('10100011000')
        ->and($modules)->toEndWith('1100011101011')
        ->and(strlen($modules))->toBe(11 * 4 + 13);
});

it('donne à chaque motif onze modules, et treize à l’arrêt', function (): void {
    foreach (range(0, 105) as $value) {
        expect(strlen(Code128::pattern($value)))->toBe(11);
    }
    expect(strlen(Code128::pattern(Code128::STOP)))->toBe(13);
});

it('refuse un caractère hors du jeu B', function (string $code): void {
    Code128::symbols($code);
})->with(['é', "B\t1", ''])->throws(InvalidArgumentException::class);
