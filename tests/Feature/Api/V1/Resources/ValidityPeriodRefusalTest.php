<?php

use App\Modules\Resources\Support\ValidityPeriod;
use Illuminate\Validation\ValidationException;

// Feature : ValidationException a besoin du conteneur (traducteur).
it('refuses an end date before the start date', function (): void {
    try {
        ValidityPeriod::fromNullable('2026-02-01', '2026-01-01');
        $this->fail('Une ValidationException était attendue.');
    } catch (ValidationException $e) {
        expect($e->errors())->toBe(['validTo' => ['La date de fin doit suivre la date de début.']]);
    }
});
