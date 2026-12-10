<?php

use App\Modules\Resources\Services\Eligibility;
use App\Modules\Resources\Support\SystemQualifications;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\Support\EligibilityFixtures as F;

/**
 * Règle d'éligibilité : une exigence `person` est remplie par le chauffeur ou
 * un équipier, `transport` par le véhicule, une remorque ou un engin ; à la
 * date de la tournée, au niveau et à la valeur demandés.
 */
beforeEach(function (): void {
    $this->seed();
    $this->organization = authOrganization();
    $this->eligibility = app(Eligibility::class);
    $this->vehicle = F::vehicle($this->organization);
    $this->tour = F::tour($this->organization, ['vehicle_id' => $this->vehicle->id]);
    $this->tailLift = F::qualification($this->organization, SystemQualifications::TAIL_LIFT);
    $this->delivery = F::service($this->organization, 'Livraison lourde');
    F::require($this->delivery, $this->tailLift, minValue: 500);
    $this->orderService = F::plan($this->tour, $this->delivery, 'SRV-42');
});

describe('tail lift of at least 500 kg', function (): void {
    it('refuses a vehicle without tail lift', function (): void {
        $result = $this->eligibility->forService($this->orderService, $this->tour);

        expect($result->ok)->toBeFalse()
            ->and($result->missing)->toBe([['qualificationCode' => 'tail_lift', 'name' => 'Hayon élévateur', 'reason' => 'absent']])
            ->and($result->messages)->toBe(['Prestation SRV-42 : exige Hayon élévateur (absent de la tournée).']);
    });

    it('accepts a 750 kg tail lift', function (): void {
        F::grant($this->vehicle, $this->tailLift, ['value' => 750]);

        expect($this->eligibility->forService($this->orderService, $this->tour)->ok)->toBeTrue();
    });

    it('refuses a 400 kg tail lift for its capacity', function (): void {
        F::grant($this->vehicle, $this->tailLift, ['value' => 400]);

        $result = $this->eligibility->forService($this->orderService, $this->tour);

        expect($result->missing[0]['reason'])->toBe('value')
            ->and($result->messages)->toBe(['Prestation SRV-42 : exige Hayon élévateur (capacité insuffisante).']);
    });

    it('accepts a tail lift carried by the trailer', function (): void {
        F::grant(F::trailer($this->organization, $this->tour), $this->tailLift, ['value' => 750]);

        expect($this->eligibility->forService($this->orderService, $this->tour)->ok)->toBeTrue();
    });

    it('accepts a tail lift carried by a loaded handling equipment', function (): void {
        F::grant(F::equipment($this->organization, $this->tour), $this->tailLift, ['value' => 500]);

        expect($this->eligibility->forTour($this->tour)->ok)->toBeTrue();
    });

    it('does not count a tail lift granted to a person', function (): void {
        $driver = F::person($this->organization);
        $this->tour->update(['driver_id' => $driver->id]);
        DB::table('resource_qualifications')->insert([
            'id' => (string) Str::ulid(), 'organization_id' => $this->organization->id, 'resource_type' => 'driver',
            'resource_id' => $driver->id, 'qualification_id' => $this->tailLift->id, 'value' => 900,
        ]);

        expect($this->eligibility->forTour($this->tour->fresh())->ok)->toBeFalse();
    });
});

describe('assembly skill of level 2', function (): void {
    beforeEach(function (): void {
        $this->assembly = F::skill($this->organization);
        $this->assemblyService = F::service($this->organization, 'Montage');
        F::require($this->assemblyService, $this->assembly, minLevel: 2);
        $this->assemblyOrder = F::plan($this->tour, $this->assemblyService, 'SRV-43');
        $this->helper = F::person($this->organization, helper: true);
        F::crew($this->tour, $this->helper);
    });

    it('accepts the skill held by the helper', function (): void {
        F::grant($this->helper, $this->assembly, ['level' => 2]);

        expect($this->eligibility->forService($this->assemblyOrder, $this->tour)->ok)->toBeTrue();
    });

    it('refuses a level 1 skill', function (): void {
        F::grant($this->helper, $this->assembly, ['level' => 1]);

        expect($this->eligibility->forService($this->assemblyOrder, $this->tour)->messages)
            ->toBe(['Prestation SRV-43 : exige Montage (niveau insuffisant).']);
    });

    it('accepts a skill valid until the tour date', function (): void {
        F::grant($this->helper, $this->assembly, ['level' => 2, 'valid_to' => F::TOUR_DATE]);

        expect($this->eligibility->forService($this->assemblyOrder, $this->tour)->ok)->toBeTrue();
    });

    it('refuses a skill expired the day before', function (): void {
        F::grant($this->helper, $this->assembly, ['level' => 3, 'valid_to' => '2026-12-14']);

        expect($this->eligibility->forService($this->assemblyOrder, $this->tour)->missing[0]['reason'])->toBe('expired');
    });

    it('treats a skill starting after the tour date as absent', function (): void {
        F::grant($this->helper, $this->assembly, ['level' => 3, 'valid_from' => '2026-12-16']);

        expect($this->eligibility->forService($this->assemblyOrder, $this->tour)->missing[0]['reason'])->toBe('absent');
    });

    it('reports the most specific reason when several holders fail', function (): void {
        $driver = F::person($this->organization);
        $this->tour->update(['driver_id' => $driver->id]);
        F::grant($driver, $this->assembly, ['level' => 3, 'valid_to' => '2026-12-01']);
        F::grant($this->helper, $this->assembly, ['level' => 1]);

        expect($this->eligibility->forService($this->assemblyOrder, $this->tour->fresh())->missing[0]['reason'])->toBe('level');
    });

    it('prefers expired over absent', function (): void {
        $driver = F::person($this->organization);
        $this->tour->update(['driver_id' => $driver->id]);
        F::grant($driver, $this->assembly, ['level' => 3, 'valid_to' => '2026-12-01']);

        expect($this->eligibility->forService($this->assemblyOrder, $this->tour->fresh())->missing[0]['reason'])->toBe('expired');
    });

    it('judges every service of the tour at once', function (): void {
        $result = $this->eligibility->forTour($this->tour);

        expect($result->ok)->toBeFalse()->and($result->messages)->toBe([
            'Prestation SRV-42 : exige Hayon élévateur (absent de la tournée).',
            'Prestation SRV-43 : exige Montage (absent de la tournée).',
        ]);
    });
});

it('ignores services planned without any requirement', function (): void {
    $tour = F::tour($this->organization);
    $free = F::plan($tour, F::service($this->organization, 'Retrait'));

    expect($this->eligibility->forService($free, $tour)->ok)->toBeTrue()
        ->and($this->eligibility->forTour($tour)->ok)->toBeTrue();
});

it('judges the tour in a bounded number of queries', function (): void {
    $count = function (): int {
        DB::flushQueryLog();
        DB::enableQueryLog();
        $this->eligibility->forTour($this->tour->fresh());
        $queries = count(DB::getQueryLog());
        DB::disableQueryLog();

        return $queries;
    };
    $before = $count();

    foreach (range(1, 5) as $ignored) {
        $service = F::service($this->organization, 'Autre');
        F::require($service, F::skill($this->organization, 'skill-'.Str::lower(Str::random(6)), 'Habilitation'));
        F::plan($this->tour, $service);
    }

    expect($count())->toBe($before);
});
