<?php

use App\Modules\Pricing\Models\PriceList;
use App\Modules\Resources\Support\DatedRows;
use App\Modules\Resources\Support\ValidityPeriod;
use Illuminate\Validation\ValidationException;

// Les listes de prix portent valid_from / valid_to : table réelle, sans DDL dans le test.
beforeEach(function (): void {
    $this->seed();
    $this->org = authOrganization();
    $this->existing = PriceList::query()->create([
        'organization_id' => $this->org->id, 'code' => 'PL-A', 'name' => 'A', 'scope' => 'global',
        'valid_from' => '2026-01-01', 'valid_to' => '2026-01-31',
    ]);
    $this->open = PriceList::query()->create([
        'organization_id' => $this->org->id, 'code' => 'PL-B', 'name' => 'B', 'scope' => 'customer',
        'valid_from' => '2026-06-01', 'valid_to' => null,
    ]);
    $this->check = fn (string $scope, ?string $from, ?string $to, ?string $ignore = null) => DatedRows::assertNoOverlap(
        PriceList::query()->where('organization_id', $this->org->id)->where('scope', $scope),
        ValidityPeriod::fromNullable($from, $to), $ignore, 'validFrom',
    );
});

it('refuses an overlapping period with a 422 on the field', function (): void {
    try {
        ($this->check)('global', '2026-01-31', '2026-02-10');
        $this->fail('Chevauchement non détecté.');
    } catch (ValidationException $e) {
        expect($e->errors())->toBe(['validFrom' => ['Une autre période de validité couvre déjà ces dates.']]);
    }
});

it('accepts a disjoint period', function (): void {
    ($this->check)('global', '2026-02-01', '2026-02-28');
    expect(true)->toBeTrue();
});

it('treats a null end as open-ended', function (): void {
    expect(fn () => ($this->check)('customer', '2030-01-01', '2030-01-02'))->toThrow(ValidationException::class)
        ->and(fn () => ($this->check)('global', '2026-02-01', null))->not->toThrow(ValidationException::class);
});

it('treats a fully open period as overlapping any row', function (): void {
    expect(fn () => ($this->check)('global', null, null))->toThrow(ValidationException::class);
});

it('ignores the row being edited', function (): void {
    ($this->check)('global', '2026-01-10', '2026-01-20', $this->existing->id);
    expect(true)->toBeTrue();
});
