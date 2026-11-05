<?php

declare(strict_types=1);

namespace Tests\Support\Mobile;

use App\Modules\Drivers\Models\Driver;
use App\Modules\Tours\Enums\TourStatus;
use Tests\Support\MobileUsers;

/**
 * Le cas de la restitution : le chauffeur de la chaîne (`SyncChain`) a chargé C-1 et C-2 et il est parti ; la tournée
 * passe ensuite à un autre chauffeur (`reassign`), dont l'appareil reste joignable. Une opération reste un tableau.
 */
final class Restitution
{
    public readonly Driver $newcomer;

    /** @var array<string, string> */
    public readonly array $newcomerHeaders;

    private function __construct(private readonly mixed $test, public readonly SyncChain $c)
    {
        [, $this->newcomer] = MobileUsers::driver($c->org, 'nouveau@depot.test');
        $this->newcomerHeaders = MobileUsers::headers($test, 'nouveau@depot.test');
    }

    /** @param  array<string, mixed>  $tour  ce que la tournée porte avant le chargement (son camion, par exemple) */
    public static function loaded(mixed $test, array $tour = []): self
    {
        $c = SyncChain::start($test);
        $c->tour->update($tour);
        $c->push('depot', [$c->prepare('C-1'), $c->prepare('C-2')]);
        $c->push('driver', [$c->load('C-1'), $c->load('C-2'), $c->depart()]);

        return new self($test, $c);
    }

    public function reassign(): void
    {
        $this->c->tour->update(['driver_id' => $this->newcomer->id, 'status' => TourStatus::IN_PROGRESS]);
    }

    /** @param  array<string, mixed>  $payload */
    public function restitute(string $barcode, array $payload = []): array
    {
        return $this->c->operation('tour.package.restitute', ['packageBarcode' => $barcode, 'condition' => 'ok', ...$payload]);
    }

    /**
     * @param  list<array<string, mixed>>  $operations
     * @return list<array<string, mixed>>
     */
    public function pushNewcomer(array $operations): array
    {
        app('auth')->forgetGuards();

        return $this->test->withHeaders($this->newcomerHeaders)->postJson('/api/v1/mobile/sync/operations', ['protocol' => 1, 'operations' => $operations])->assertOk()->json('results');
    }

    /** @return list<array<string, mixed>> */
    public function list(): array
    {
        return $this->c->pull('driver', 'bootstrap', ['scope' => 'driver'])->assertOk()->json('entities.truckRestitutions');
    }
}
